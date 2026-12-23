import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Recipe, ScaledStep } from '../types/recipe';
import { sound } from '../utils/sound';
import { useBrewTimer, clearPersistedBrewTimer } from '../hooks/useBrewTimer';
import { useFloatingPiP } from '../hooks/useFloatingPiP';
import { FloatingPiPContent } from './FloatingPiPContent';
import {
  ChevronLeft,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Award,
  AlertTriangle,
  PictureInPicture2,
  X,
} from 'lucide-react';

interface BrewingTimerViewProps {
  recipe: Recipe;
  coffeeAmount: number;
  waterAmount: number;
  scaledSteps: ScaledStep[];
  iceAmount?: number;
  onClose: () => void;
}

const CIRCLE_RADIUS = 120;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

function formatTime(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const BrewingTimerView: React.FC<BrewingTimerViewProps> = ({
  recipe,
  coffeeAmount,
  waterAmount,
  scaledSteps,
  iceAmount,
  onClose,
}) => {
  const [isMuted, setIsMuted] = useState<boolean>(() => !sound.enabled);
  const [showExitConfirm, setShowExitConfirm] = useState<boolean>(false);

  const progressCircleRef = useRef<SVGCircleElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const {
    status,
    isRunning,
    isCompleted,
    currentStepIndex,
    stepSecondsLeft,
    totalElapsedSeconds,
    totalBrewSeconds,
    slideKey,
    reset,
    togglePlayPause,
    jumpToStep,
    skipNextStep,
    getLiveTiming,
  } = useBrewTimer(recipe.id, scaledSteps);

  const currentStep = scaledSteps[currentStepIndex] || scaledSteps[0];
  const nextStep = scaledSteps[currentStepIndex + 1] || null;

  const nowLabel = useMemo(() => {
    if (!currentStep) return '';
    if (
      currentStep.type === 'wait' ||
      currentStep.type === 'stir' ||
      currentStep.type === 'swirl'
    ) {
      return currentStep.title;
    }
    return `注水至 ${currentStep.accumulatedWater}g`;
  }, [currentStep]);

  const nextLabel = useMemo(() => {
    if (!nextStep) return '即將完成 · 享受咖啡香氣';
    if (nextStep.type === 'wait') {
      return nextStep.title;
    }
    if (nextStep.scaledWater > 0) {
      return `注水至 ${nextStep.accumulatedWater}g (${nextStep.duration}s)`;
    }
    return `${nextStep.title} (${nextStep.duration}s)`;
  }, [nextStep]);

  const stepDuration = currentStep?.duration || 1;
  const stepProgressRatio = useMemo(() => {
    if (isCompleted) return 1;
    return Math.max(0, Math.min(1, (stepDuration - stepSecondsLeft) / stepDuration));
  }, [isCompleted, stepDuration, stepSecondsLeft]);

  const overallProgressRatio = useMemo(() => {
    if (isCompleted) return 1;
    return Math.max(0, Math.min(1, totalElapsedSeconds / Math.max(1, totalBrewSeconds)));
  }, [isCompleted, totalBrewSeconds, totalElapsedSeconds]);

  const targetWeight = currentStep ? currentStep.accumulatedWater : 0;

  const pipRenderData = useMemo(
    () => ({
      recipeName: recipe.name,
      status,
      currentStepIndex,
      totalSteps: scaledSteps.length,
      stepSecondsLeft,
      stepProgressRatio,
      overallProgressRatio,
      totalElapsedSeconds,
      totalBrewSeconds,
      nowLabel,
      nextLabel,
      targetWeight,
      totalWater: waterAmount,
    }),
    [
      recipe.name,
      status,
      currentStepIndex,
      scaledSteps.length,
      stepSecondsLeft,
      stepProgressRatio,
      overallProgressRatio,
      totalElapsedSeconds,
      totalBrewSeconds,
      nowLabel,
      nextLabel,
      targetWeight,
      waterAmount,
    ]
  );

  const {
    videoRef,
    isPiPActive,
    pipPortalContainer,
    pipNotice,
    dismissPipNotice,
    togglePiP,
    closePiP,
  } = useFloatingPiP({
    renderData: pipRenderData,
    onTogglePlayPause: togglePlayPause,
  });

  // Smooth 60fps SVG ring & progress bar animation via requestAnimationFrame when visible & running
  useEffect(() => {
    const applyVisualProgress = () => {
      const live = getLiveTiming();
      const sRatio =
        live.status === 'completed'
          ? 1
          : Math.max(
              0,
              Math.min(
                1,
                (live.stepDurationMs - live.stepRemainingMs) /
                  Math.max(1, live.stepDurationMs)
              )
            );
      const oRatio =
        live.status === 'completed'
          ? 1
          : Math.max(0, Math.min(1, live.totalElapsedMs / Math.max(1, live.totalBrewMs)));

      if (progressCircleRef.current) {
        const offset = CIRCLE_CIRCUMFERENCE - sRatio * CIRCLE_CIRCUMFERENCE;
        progressCircleRef.current.style.strokeDashoffset = `${offset}`;
      }
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${oRatio * 100}%`;
      }
    };

    applyVisualProgress();

    if (!isRunning || isCompleted) {
      return;
    }

    let rafId = 0;
    const tick = () => {
      if (document.visibilityState === 'visible') {
        applyVisualProgress();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isRunning, isCompleted, currentStepIndex, getLiveTiming]);

  const handleToggleMute = () => {
    sound.unlock();
    sound.enabled = !sound.enabled;
    setIsMuted(!sound.enabled);
  };

  const handleExitClick = () => {
    if (isRunning || totalElapsedSeconds > 0 || status === 'paused') {
      setShowExitConfirm(true);
    } else {
      closePiP();
      clearPersistedBrewTimer();
      onClose();
    }
  };

  const handleConfirmExit = () => {
    setShowExitConfirm(false);
    closePiP();
    clearPersistedBrewTimer();
    onClose();
  };

  const handleCompleteClose = () => {
    closePiP();
    clearPersistedBrewTimer();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[var(--bg-primary)] text-[var(--text-main)] flex flex-col justify-between overflow-y-auto select-none safe-top safe-bottom">
      {/* Hidden 1x1 DOM-mounted video for Canvas-to-Video PiP (Tiers 2 & 3) */}
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        disablePictureInPicture={false}
        aria-hidden="true"
        style={{
          position: 'fixed',
          width: '1px',
          height: '1px',
          opacity: 0.001,
          pointerEvents: 'none',
          top: 0,
          left: 0,
        }}
      />

      {/* Top Bar */}
      <div className="px-5 pt-2 pb-1 flex items-center justify-between">
        <button
          type="button"
          onClick={handleExitClick}
          className="w-11 h-11 rounded-full liquid-glass-secondary flex items-center justify-center transition-colors cursor-pointer"
          aria-label="返回上一頁"
        >
          <ChevronLeft size={22} />
        </button>

        {/* Step Capsule Badge */}
        <div className="px-4 py-1.5 rounded-full liquid-glass-secondary text-xs font-medium tracking-wider">
          第 {currentStepIndex + 1} / {scaledSteps.length} 步
        </div>

        {/* Right Controls: Floating PiP + Sound Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePiP}
            className={`relative w-11 h-11 rounded-full liquid-glass-secondary flex items-center justify-center transition-all cursor-pointer ${
              isPiPActive
                ? 'ring-2 ring-[var(--accent-coffee)] text-[var(--accent-coffee)]'
                : ''
            }`}
            aria-label={isPiPActive ? '關閉浮動計時視窗' : '開啟浮動計時視窗 (PiP)'}
            title={isPiPActive ? '關閉浮動計時視窗' : '開啟浮動計時視窗 (PiP)'}
          >
            <PictureInPicture2 size={18} />
            {isPiPActive && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--accent-coffee)] animate-pulse" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className="w-11 h-11 rounded-full liquid-glass-secondary flex items-center justify-center transition-colors cursor-pointer"
            aria-label={isMuted ? '開啟聲音' : '靜音'}
          >
            {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </div>

      {/* Tier 4 Non-blocking Notice Banner */}
      {pipNotice && (
        <div className="mx-5 mt-1 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--accent-coffee)]/40 text-xs text-[var(--text-main)] flex items-start gap-2.5 shadow-md fade-enter">
          <PictureInPicture2
            size={16}
            className="text-[var(--accent-coffee)] shrink-0 mt-0.5"
          />
          <p className="flex-1 leading-relaxed text-[var(--text-muted)]">
            {pipNotice}
          </p>
          <button
            type="button"
            onClick={dismissPipNotice}
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer shrink-0"
            aria-label="關閉提示"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Main Center Area */}
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-1">
        <div className="text-center mb-1">
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-[var(--text-main)] tracking-wide">
            {recipe.name}
          </h2>
        </div>

        {/* Big Circular Countdown Ring */}
        <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center my-1">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 280 280">
            <circle
              cx="140"
              cy="140"
              r={CIRCLE_RADIUS}
              fill="transparent"
              stroke="var(--border-color)"
              strokeWidth="5"
            />
            <circle
              ref={progressCircleRef}
              cx="140"
              cy="140"
              r={CIRCLE_RADIUS}
              fill="transparent"
              stroke="var(--accent-coffee)"
              strokeWidth="5"
              strokeDasharray={CIRCLE_CIRCUMFERENCE}
              strokeDashoffset={
                CIRCLE_CIRCUMFERENCE - stepProgressRatio * CIRCLE_CIRCUMFERENCE
              }
              strokeLinecap="round"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="text-xs text-[var(--text-muted)] tracking-widest uppercase mb-0.5 font-medium">
              本段倒數
            </span>
            <span className="font-serif tabular-nums text-6xl sm:text-7xl font-light text-[var(--text-main)] tracking-tight leading-none my-1">
              {formatTime(stepSecondsLeft)}
            </span>
            <span className="text-xs text-[var(--text-muted)] tracking-wider mt-1 font-mono tabular-nums">
              {formatTime(totalElapsedSeconds)} / {formatTime(totalBrewSeconds)}
            </span>
          </div>
        </div>

        {/* Dynamic Now & Next Push-Transition Area */}
        <div className="w-full max-w-xs text-center my-1.5 min-h-[66px] flex flex-col justify-center overflow-hidden">
          <div key={slideKey} className="step-slide-in flex flex-col items-center">
            <div className="text-base sm:text-lg font-bold text-[var(--accent-coffee)] tracking-wide flex items-center justify-center gap-1.5">
              <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-[var(--accent-coffee)]/15 text-[var(--accent-coffee)] font-bold">
                NOW
              </span>
              <span>{nowLabel}</span>
            </div>

            <div className="text-xs sm:text-sm text-[var(--text-muted)] tracking-normal mt-1 flex items-center justify-center gap-1.5">
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-card-sub)] border border-[var(--border-color)] text-[var(--text-muted)]">
                NEXT
              </span>
              <span className="truncate max-w-[240px]">{nextLabel}</span>
            </div>
          </div>
        </div>

        {/* Target Weight on Scale */}
        <div className="text-center my-1 py-1 px-4 rounded-2xl bg-[var(--bg-card-sub)] border border-[var(--border-color)] inline-flex flex-col items-center shadow-xs">
          <span className="text-[11px] text-[var(--text-muted)] tracking-wider font-medium">
            秤上應為
          </span>
          <div className="flex items-baseline justify-center gap-1 font-serif tabular-nums">
            <span className="text-3xl sm:text-4xl font-bold text-[var(--text-main)]">
              {currentStep.accumulatedWater}
            </span>
            <span className="text-base text-[var(--accent-coffee)] font-sans font-medium mr-1.5">
              g
            </span>
            <span className="text-sm text-[var(--text-muted)] opacity-60">/</span>
            <span className="text-sm text-[var(--text-muted)] ml-1.5 font-medium">
              {waterAmount} g
            </span>
          </div>
        </div>
      </div>

      {/* Video-style Progress Bar */}
      <div className="px-6 pb-2">
        <div className="relative w-full h-2.5 mb-2 bg-[var(--bg-card-sub)] border border-[var(--border-color)] rounded-full overflow-hidden shadow-inner">
          <div
            ref={progressBarRef}
            style={{ width: `${overallProgressRatio * 100}%` }}
            className="h-full rounded-full bg-[var(--accent-coffee)]"
          />
          <div className="absolute inset-0 flex justify-between pointer-events-none">
            {scaledSteps.map((_, idx) => {
              if (idx === 0) return null;
              let elapsedBefore = 0;
              for (let i = 0; i < idx; i++) elapsedBefore += scaledSteps[i].duration;
              const markPercent = (elapsedBefore / totalBrewSeconds) * 100;
              return (
                <div
                  key={idx}
                  style={{ left: `${markPercent}%` }}
                  className="absolute top-0 bottom-0 w-[1.5px] bg-[var(--bg-primary)]/80 z-10"
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-mono tabular-nums px-0.5">
          <span className="text-[var(--accent-coffee)] font-sans font-medium truncate mr-2">
            步驟 {currentStepIndex + 1}: {currentStep.title}
          </span>
          <span className="shrink-0">
            {formatTime(totalElapsedSeconds)} / {formatTime(totalBrewSeconds)}
          </span>
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="px-8 pb-4 pt-1 flex items-center justify-center gap-7">
        <button
          type="button"
          onClick={() => jumpToStep(currentStepIndex - 1)}
          disabled={currentStepIndex === 0}
          className={`w-13 h-13 rounded-full liquid-glass-secondary flex items-center justify-center transition-all ${
            currentStepIndex === 0
              ? 'opacity-25 cursor-not-allowed'
              : 'cursor-pointer active:scale-95'
          }`}
          aria-label="上一步"
        >
          <ChevronLeft size={24} />
        </button>

        <button
          type="button"
          onClick={togglePlayPause}
          className="w-18 h-18 rounded-full liquid-glass flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer shadow-lg"
          aria-label={isCompleted ? '重新開始' : isRunning ? '暫停' : '開始'}
        >
          {isCompleted ? (
            <RotateCcw size={28} />
          ) : isRunning ? (
            <Pause size={30} fill="currentColor" />
          ) : (
            <Play size={30} fill="currentColor" className="ml-1" />
          )}
        </button>

        <button
          type="button"
          onClick={() => jumpToStep(currentStepIndex + 1)}
          disabled={currentStepIndex === scaledSteps.length - 1}
          className={`w-13 h-13 rounded-full liquid-glass-secondary flex items-center justify-center transition-all ${
            currentStepIndex === scaledSteps.length - 1
              ? 'opacity-25 cursor-not-allowed'
              : 'cursor-pointer active:scale-95'
          }`}
          aria-label="下一步"
        >
          <span className="rotate-180 flex items-center justify-center">
            <ChevronLeft size={24} />
          </span>
        </button>
      </div>

      {/* Tier 1: Document Picture-in-Picture React Portal */}
      {pipPortalContainer &&
        createPortal(
          <FloatingPiPContent
            recipeName={recipe.name}
            status={status}
            currentStepIndex={currentStepIndex}
            totalSteps={scaledSteps.length}
            stepSecondsLeft={stepSecondsLeft}
            totalElapsedSeconds={totalElapsedSeconds}
            totalBrewSeconds={totalBrewSeconds}
            nowLabel={nowLabel}
            nextLabel={nextLabel}
            targetWeight={currentStep.accumulatedWater}
            totalWater={waterAmount}
            onTogglePlayPause={togglePlayPause}
            onSkipNext={skipNextStep}
            onReset={reset}
          />,
          pipPortalContainer
        )}

      {/* Exit Confirmation Modal */}
      {showExitConfirm &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-5 fade-enter">
            <div className="w-full max-w-xs bg-[var(--bg-card)] border border-[var(--border-color)] rounded-3xl p-6 shadow-2xl text-center animate-pop-in">
              <div className="w-12 h-12 rounded-full bg-[var(--accent-coffee)]/15 text-[var(--accent-coffee)] flex items-center justify-center mx-auto mb-3">
                <AlertTriangle size={24} />
              </div>

              <h3 className="text-lg font-serif font-bold text-[var(--text-main)] mb-1.5">
                結束沖煮？
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed mb-5">
                計時器正在運作中，確定要結束本次沖煮並返回嗎？
              </p>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(false)}
                  className="flex-1 py-3 rounded-2xl liquid-glass-secondary font-medium text-xs transition-colors cursor-pointer"
                >
                  繼續沖煮
                </button>
                <button
                  type="button"
                  onClick={handleConfirmExit}
                  className="flex-1 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-colors cursor-pointer shadow-md"
                >
                  確定退出
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Completion Modal */}
      {isCompleted &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-[var(--bg-primary)]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-fade-in safe-top safe-bottom">
            <div className="w-16 h-16 rounded-full bg-[var(--bg-card-sub)] border border-[var(--accent-coffee)] flex items-center justify-center text-[var(--accent-coffee)] mb-3">
              <Award size={36} />
            </div>

            <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[var(--text-main)] mb-1.5">
              沖煮完成！
            </h2>
            <p className="text-sm text-[var(--text-muted)] mb-5">
              享受這杯精心萃取的 {recipe.name}
            </p>

            <div className="w-full max-w-xs bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-4 mb-5 text-left space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>使用配方</span>
                <span className="text-[var(--text-main)] font-medium">
                  {recipe.name}
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>粉水參數</span>
                <span className="text-[var(--accent-coffee)] font-medium font-mono">
                  {coffeeAmount}g /{' '}
                  {iceAmount && iceAmount > 0
                    ? `熱水 ${waterAmount}g + 冰塊 ${iceAmount}g`
                    : `${waterAmount}g`}
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>總沖煮時間</span>
                <span className="text-[var(--text-main)] font-medium font-mono tabular-nums">
                  {formatTime(totalElapsedSeconds)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={reset}
                className="w-full py-3.5 liquid-glass-secondary font-medium text-sm rounded-2xl transition-colors cursor-pointer"
              >
                再次沖煮
              </button>
              <button
                type="button"
                onClick={handleCompleteClose}
                className="w-full py-3.5 liquid-glass font-bold text-sm rounded-2xl shadow-lg cursor-pointer"
              >
                完成並返回模板庫
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default BrewingTimerView;
