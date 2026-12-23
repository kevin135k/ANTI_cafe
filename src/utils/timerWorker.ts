export interface TimerWorkerHandle {
  start: () => void;
  stop: () => void;
  terminate: () => void;
}

const WORKER_SOURCE = `
let timerId = null;
self.onmessage = function(e) {
  const data = e.data || {};
  if (data.type === 'start') {
    const interval = typeof data.intervalMs === 'number' ? data.intervalMs : 200;
    if (timerId !== null) clearInterval(timerId);
    timerId = setInterval(function() {
      self.postMessage({ type: 'tick', now: Date.now() });
    }, interval);
  } else if (data.type === 'stop') {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
`;

/**
 * Creates a background-resilient Web Worker ticker (with setInterval fallback)
 * so timestamp-based timers continue ticking accurately when the tab is backgrounded.
 */
export function createTimerWorker(
  onTick: () => void,
  intervalMs = 200
): TimerWorkerHandle {
  if (typeof window !== 'undefined' && typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const worker = new Worker(blobUrl);
      URL.revokeObjectURL(blobUrl);

      worker.onmessage = (e: MessageEvent<{ type?: string }>) => {
        if (e.data?.type === 'tick') {
          onTick();
        }
      };

      return {
        start: () => worker.postMessage({ type: 'start', intervalMs }),
        stop: () => worker.postMessage({ type: 'stop' }),
        terminate: () => {
          worker.postMessage({ type: 'stop' });
          worker.terminate();
        },
      };
    } catch {
      // Fallback to main-thread interval if Worker construction is blocked
    }
  }

  let fallbackId: ReturnType<typeof setInterval> | null = null;
  return {
    start: () => {
      if (fallbackId !== null) clearInterval(fallbackId);
      fallbackId = setInterval(onTick, intervalMs);
    },
    stop: () => {
      if (fallbackId !== null) {
        clearInterval(fallbackId);
        fallbackId = null;
      }
    },
    terminate: () => {
      if (fallbackId !== null) {
        clearInterval(fallbackId);
        fallbackId = null;
      }
    },
  };
}
