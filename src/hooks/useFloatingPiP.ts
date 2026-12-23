import { useState, useEffect, useRef, useCallback } from 'react';
import { sound } from '../utils/sound';
import {
  drawPiPTimerFrame,
  PIP_LOGICAL_WIDTH,
  PIP_LOGICAL_HEIGHT,
  PIP_DPR,
  type PiPRenderData,
} from '../utils/pipCanvasRenderer';

export type PiPTier = 'document-pip' | 'video-pip' | 'webkit-pip' | 'unsupported';

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

interface WebKitVideoElement extends HTMLVideoElement {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
  webkitPresentationMode?: string;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

interface UseFloatingPiPOptions {
  renderData: PiPRenderData;
  onTogglePlayPause: () => void;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as NavigatorWithStandalone;
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

function detectPiPTier(videoEl: WebKitVideoElement | null): PiPTier {
  if (typeof window === 'undefined') return 'unsupported';
  if ('documentPictureInPicture' in window) {
    return 'document-pip';
  }
  if (
    videoEl &&
    typeof videoEl.webkitSupportsPresentationMode === 'function' &&
    videoEl.webkitSupportsPresentationMode('picture-in-picture')
  ) {
    return 'webkit-pip';
  }
  if (
    typeof document !== 'undefined' &&
    document.pictureInPictureEnabled &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype
  ) {
    return 'video-pip';
  }
  return 'unsupported';
}

function cloneStylesToPiPWindow(pipWin: Window): void {
  pipWin.document.documentElement.className = document.documentElement.className;
  pipWin.document.title = 'ANTI_cafe 計時器';

  for (const styleSheet of Array.from(document.styleSheets)) {
    try {
      const cssRules = Array.from(styleSheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      const style = pipWin.document.createElement('style');
      style.textContent = cssRules;
      pipWin.document.head.appendChild(style);
    } catch {
      if (styleSheet.href) {
        const link = pipWin.document.createElement('link');
        link.rel = 'stylesheet';
        link.href = styleSheet.href;
        pipWin.document.head.appendChild(link);
      }
    }
  }
}

export function useFloatingPiP({
  renderData,
  onTogglePlayPause,
}: UseFloatingPiPOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const renderDataRef = useRef<PiPRenderData>(renderData);
  const toggleCallbackRef = useRef<() => void>(onTogglePlayPause);

  const [isPiPActive, setIsPiPActive] = useState<boolean>(false);
  const [pipPortalContainer, setPipPortalContainer] = useState<HTMLElement | null>(null);
  const [pipNotice, setPipNotice] = useState<string | null>(null);
  const [isStandalone] = useState<boolean>(() => detectStandalone());

  // Keep refs updated in effects (React Compiler safe)
  useEffect(() => {
    renderDataRef.current = renderData;
  }, [renderData]);

  useEffect(() => {
    toggleCallbackRef.current = onTogglePlayPause;
  }, [onTogglePlayPause]);

  // Keep Document PiP window theme class synced if user toggles theme
  useEffect(() => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.document.documentElement.className =
        document.documentElement.className;
    }
  }, [renderData]);

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawPiPTimerFrame(ctx, renderDataRef.current);
  }, []);

  const ensureCanvasAndStream = useCallback((): WebKitVideoElement | null => {
    const video = videoRef.current as WebKitVideoElement | null;
    if (!video) return null;

    if (!canvasRef.current) {
      const canvas = document.createElement('canvas');
      canvas.width = PIP_LOGICAL_WIDTH * PIP_DPR;
      canvas.height = PIP_LOGICAL_HEIGHT * PIP_DPR;
      canvasRef.current = canvas;
    }

    // Draw initial frame BEFORE captureStream() so iOS/Safari has valid video frames
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) {
      drawPiPTimerFrame(ctx, renderDataRef.current);
    }

    if (!streamRef.current) {
      const stream = canvasRef.current.captureStream(10);
      streamRef.current = stream;
      video.srcObject = stream;
    }

    return video;
  }, []);

  // Redraw canvas whenever renderData updates while video PiP is active
  useEffect(() => {
    if (!isPiPActive || pipPortalContainer) return;
    redrawCanvas();
  }, [isPiPActive, pipPortalContainer, renderData, redrawCanvas]);

  // Keep-alive 1000ms canvas redraw + MediaSession sync while Video PiP is active
  useEffect(() => {
    if (!isPiPActive || pipPortalContainer) return;

    sound.startKeepAlive();
    const keepAliveId = setInterval(() => {
      redrawCanvas();
    }, 1000);

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: renderData.recipeName,
          artist: renderData.nowLabel,
          album: 'ANTI_cafe 手沖計時',
        });
        navigator.mediaSession.playbackState =
          renderData.status === 'running' ? 'playing' : 'paused';
        navigator.mediaSession.setActionHandler('play', () => {
          toggleCallbackRef.current();
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          toggleCallbackRef.current();
        });
      } catch {
        // Ignore MediaSession errors on unsupported platforms
      }
    }

    return () => {
      clearInterval(keepAliveId);
      sound.stopKeepAlive();
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.setActionHandler('play', null);
          navigator.mediaSession.setActionHandler('pause', null);
        } catch {
          // Ignore
        }
      }
    };
  }, [
    isPiPActive,
    pipPortalContainer,
    redrawCanvas,
    renderData.recipeName,
    renderData.nowLabel,
    renderData.status,
  ]);

  // Listen to native video PiP enter/leave events
  useEffect(() => {
    const video = videoRef.current as WebKitVideoElement | null;
    if (!video) return;

    const handleEnter = () => setIsPiPActive(true);
    const handleLeave = () => setIsPiPActive(false);
    const handleWebKitChange = () => {
      const active = video.webkitPresentationMode === 'picture-in-picture';
      setIsPiPActive(active);
    };

    video.addEventListener('enterpictureinpicture', handleEnter);
    video.addEventListener('leavepictureinpicture', handleLeave);
    video.addEventListener('webkitpresentationmodechanged', handleWebKitChange);

    return () => {
      video.removeEventListener('enterpictureinpicture', handleEnter);
      video.removeEventListener('leavepictureinpicture', handleLeave);
      video.removeEventListener('webkitpresentationmodechanged', handleWebKitChange);
    };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      if (document.pictureInPictureElement) {
        void document.exitPictureInPicture().catch(() => {});
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      sound.stopKeepAlive();
    };
  }, []);

  const closePiP = useCallback(() => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
    }
    setPipPortalContainer(null);

    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {});
    }

    const video = videoRef.current as WebKitVideoElement | null;
    if (video && video.webkitPresentationMode === 'picture-in-picture') {
      video.webkitSetPresentationMode?.('inline');
    }

    setIsPiPActive(false);
  }, []);

  const togglePiP = useCallback(() => {
    sound.unlock();
    setPipNotice(null);

    if (isPiPActive) {
      closePiP();
      return;
    }

    const video = videoRef.current as WebKitVideoElement | null;
    const tier = detectPiPTier(video);

    if (tier === 'document-pip') {
      const docPip = (
        window as unknown as { documentPictureInPicture: DocumentPictureInPictureApi }
      ).documentPictureInPicture;

      void docPip
        .requestWindow({ width: 340, height: 200 })
        .then((pipWin) => {
          pipWindowRef.current = pipWin;
          cloneStylesToPiPWindow(pipWin);
          pipWin.document.body.style.margin = '0';
          pipWin.document.body.style.backgroundColor = 'var(--bg-primary)';

          const container = pipWin.document.createElement('div');
          container.id = 'pip-root';
          pipWin.document.body.appendChild(container);

          pipWin.addEventListener(
            'pagehide',
            () => {
              pipWindowRef.current = null;
              setPipPortalContainer(null);
              setIsPiPActive(false);
            },
            { once: true }
          );

          setPipPortalContainer(container);
          setIsPiPActive(true);
        })
        .catch(() => {
          setPipNotice('無法開啟浮動視窗，請確認瀏覽器未封鎖彈出式視窗。');
        });
      return;
    }

    if (tier === 'webkit-pip') {
      const readyVideo = ensureCanvasAndStream();
      if (!readyVideo || !readyVideo.webkitSetPresentationMode) {
        setPipNotice('無法初始化 Safari 浮動視窗。');
        return;
      }
      // Must be called synchronously inside the click handler for Safari/iOS
      void readyVideo.play().catch(() => {});
      try {
        readyVideo.webkitSetPresentationMode('picture-in-picture');
        setIsPiPActive(true);
      } catch {
        setPipNotice(
          isStandalone
            ? 'iOS 主畫面 App (Standalone) 模式限制子母畫面。請改用 Safari 分頁開啟以使用 PiP，計時器仍會在背景透過時間戳記精準同步。'
            : '無法啟動 Safari 子母畫面。'
        );
      }
      return;
    }

    if (tier === 'video-pip') {
      const readyVideo = ensureCanvasAndStream();
      if (!readyVideo) {
        setPipNotice('無法初始化子母畫面視訊串流。');
        return;
      }
      void readyVideo
        .play()
        .then(() => readyVideo.requestPictureInPicture())
        .then(() => {
          setIsPiPActive(true);
        })
        .catch(() => {
          setPipNotice('無法啟動子母畫面 (PiP)，請確認裝置與瀏覽器支援。');
        });
      return;
    }

    // Tier 4: Unsupported / iOS Standalone PWA
    setPipNotice(
      isStandalone
        ? 'iOS 主畫面 App (Standalone) 模式限制子母畫面 (PiP)。若需浮動視窗請改用 Safari 分頁開啟；計時器在背景仍會透過時間戳記精準同步。'
        : '目前瀏覽器不支援浮動子母畫面 (PiP)，計時器仍會在背景透過時間戳記精準同步。'
    );
  }, [closePiP, ensureCanvasAndStream, isPiPActive, isStandalone]);

  return {
    videoRef,
    isPiPActive,
    pipPortalContainer,
    pipNotice,
    dismissPipNotice: () => setPipNotice(null),
    togglePiP,
    closePiP,
  };
}
