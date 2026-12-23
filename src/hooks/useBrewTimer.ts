import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import confetti from 'canvas-confetti';
import type { ScaledStep } from '../types/recipe';
import { sound } from '../utils/sound';
import { requestWakeLock, releaseWakeLock } from '../utils/wakeLock';
import { createTimerWorker } from '../utils/timerWorker';
import type { TimerWorkerHandle } from '../utils/timerWorker';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

interface InternalTimerState {
  recipeId: string;
  stepsSignature: string;
  status: TimerStatus;
  currentStepIndex: number;
  stepEndTime: number | null;
  remainingMs: number;
  lastUpdatedAt: number;
}

export interface BrewTimerUiSnapshot {
  status: TimerStatus;
  currentStepIndex: number;
  stepSecondsLeft: number;
  totalElapsedSeconds: number;
  totalBrewSeconds: number;
  slideKey: number;
}

export interface LiveTimingSnapshot {
  status: TimerStatus;
  currentStepIndex: number;
  stepRemainingMs: number;
  stepDurationMs: number;
  totalElapsedMs: number;
  totalBrewMs: number;
}

const STORAGE_KEY = 'anti_cafe_brew_timer_v1';

function buildStepsSignature(steps: ScaledStep[]): string {
  return steps.map((s) => `${s.duration}:${s.accumulatedWater}`).join('|');
}

function getCompletedStepsDurationMs(steps: ScaledStep[], currentStepIndex: number): number {
  let ms = 0;
  for (let i = 0; i < currentStepIndex && i < steps.length; i++) {
    ms += (steps[i]?.duration || 0) * 1000;
  }
  return ms;
}

function computeTotalBrewSeconds(steps: ScaledStep[]): number {
  return steps.reduce((acc, s) => acc + s.duration, 0) || 1;
}

function resolveRunningState(
  state: InternalTimerState,
  steps: ScaledStep[],
  now: number
): { next: InternalTimerState; advancedSteps: number; justCompleted: boolean } {
  if (state.status !== 'running' || state.stepEndTime === null) {
    return { next: state, advancedSteps: 0, justCompleted: false };
  }

  const rawRemaining = state.stepEndTime - now;
  if (rawRemaining > 0) {
    return {
      next: {
        ...state,
        remainingMs: rawRemaining,
        lastUpdatedAt: now,
      },
      advancedSteps: 0,
      justCompleted: false,
    };
  }

  let idx = state.currentStepIndex;
  let overshootMs = -rawRemaining;
  let advancedSteps = 0;

  while (idx < steps.length - 1) {
    idx += 1;
    advancedSteps += 1;
    const nextDurationMs = Math.max(1000, (steps[idx]?.duration || 1) * 1000);
    if (overshootMs < nextDurationMs) {
      const nextRemaining = nextDurationMs - overshootMs;
      return {
        next: {
          ...state,
          status: 'running',
          currentStepIndex: idx,
          remainingMs: nextRemaining,
          stepEndTime: now + nextRemaining,
          lastUpdatedAt: now,
        },
        advancedSteps,
        justCompleted: false,
      };
    }
    overshootMs -= nextDurationMs;
  }

  // All steps finished
  return {
    next: {
      ...state,
      status: 'completed',
      currentStepIndex: Math.max(0, steps.length - 1),
      remainingMs: 0,
      stepEndTime: null,
      lastUpdatedAt: now,
    },
    advancedSteps,
    justCompleted: true,
  };
}

function toUiSnapshot(
  state: InternalTimerState,
  steps: ScaledStep[],
  slideKey: number
): BrewTimerUiSnapshot {
  const totalBrewSeconds = computeTotalBrewSeconds(steps);
  const currentStepDurationMs = (steps[state.currentStepIndex]?.duration || 1) * 1000;
  const completedMs = getCompletedStepsDurationMs(steps, state.currentStepIndex);
  const currentStepElapsedMs = Math.max(0, currentStepDurationMs - state.remainingMs);
  const totalElapsedSeconds =
    state.status === 'completed'
      ? totalBrewSeconds
      : Math.min(totalBrewSeconds, Math.floor((completedMs + currentStepElapsedMs) / 1000));

  const stepSecondsLeft =
    state.status === 'completed'
      ? 0
      : Math.max(0, Math.ceil(state.remainingMs / 1000));

  return {
    status: state.status,
    currentStepIndex: state.currentStepIndex,
    stepSecondsLeft,
    totalElapsedSeconds,
    totalBrewSeconds,
    slideKey,
  };
}

function persistState(state: InternalTimerState): void {
  try {
    if (state.status === 'idle') {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearPersistedBrewTimer(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function loadInitialState(
  recipeId: string,
  steps: ScaledStep[],
  stepsSignature: string
): InternalTimerState {
  const defaultDurationMs = (steps[0]?.duration || 10) * 1000;
  const fallback: InternalTimerState = {
    recipeId,
    stepsSignature,
    status: 'idle',
    currentStepIndex: 0,
    stepEndTime: null,
    remainingMs: defaultDurationMs,
    lastUpdatedAt: Date.now(),
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<InternalTimerState>;
    if (
      parsed.recipeId !== recipeId ||
      parsed.stepsSignature !== stepsSignature ||
      typeof parsed.currentStepIndex !== 'number' ||
      typeof parsed.remainingMs !== 'number'
    ) {
      return fallback;
    }

    const validIdx = Math.max(0, Math.min(steps.length - 1, parsed.currentStepIndex));
    const hydrated: InternalTimerState = {
      recipeId,
      stepsSignature,
      status: parsed.status || 'idle',
      currentStepIndex: validIdx,
      stepEndTime: typeof parsed.stepEndTime === 'number' ? parsed.stepEndTime : null,
      remainingMs: parsed.remainingMs,
      lastUpdatedAt: typeof parsed.lastUpdatedAt === 'number' ? parsed.lastUpdatedAt : Date.now(),
    };

    if (hydrated.status === 'running') {
      return resolveRunningState(hydrated, steps, Date.now()).next;
    }
    return hydrated;
  } catch {
    return fallback;
  }
}

export function useBrewTimer(recipeId: string, scaledSteps: ScaledStep[]) {
  const stepsSignature = useMemo(() => buildStepsSignature(scaledSteps), [scaledSteps]);

  const [initialInternal] = useState<InternalTimerState>(() =>
    loadInitialState(recipeId, scaledSteps, stepsSignature)
  );

  const timerRef = useRef<InternalTimerState>(initialInternal);
  const slideKeyRef = useRef<number>(0);
  const lastBeepRef = useRef<string>('');
  const workerRef = useRef<TimerWorkerHandle | null>(null);

  const [ui, setUi] = useState<BrewTimerUiSnapshot>(() =>
    toUiSnapshot(initialInternal, scaledSteps, 0)
  );

  const syncFromClock = useCallback(() => {
    const cur = timerRef.current;
    if (cur.status !== 'running' || cur.stepEndTime === null) {
      return;
    }

    const now = Date.now();
    const { next, advancedSteps, justCompleted } = resolveRunningState(
      cur,
      scaledSteps,
      now
    );

    timerRef.current = next;

    // Countdown beeps (3, 2, 1) when staying in the same step
    if (advancedSteps === 0 && !justCompleted && next.status === 'running') {
      const secLeft = Math.ceil(next.remainingMs / 1000);
      if (secLeft >= 1 && secLeft <= 3) {
        const beepToken = `${next.currentStepIndex}:${secLeft}`;
        if (lastBeepRef.current !== beepToken) {
          lastBeepRef.current = beepToken;
          sound.playCountdownBeep(secLeft === 1 ? 880 : 587.33, secLeft === 1 ? 0.15 : 0.08);
        }
      }
    }

    if (advancedSteps > 0 && !justCompleted) {
      slideKeyRef.current += 1;
      lastBeepRef.current = '';
      sound.playStepChime();
      persistState(next);
    }

    if (justCompleted) {
      lastBeepRef.current = '';
      persistState(next);
      sound.playCompleteSound();
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#d4a373', '#e8cbb0', '#ffffff', '#ffd166'],
      });
      void releaseWakeLock();
    }

    const nextUi = toUiSnapshot(next, scaledSteps, slideKeyRef.current);
    setUi((prev) => {
      if (
        prev.status === nextUi.status &&
        prev.currentStepIndex === nextUi.currentStepIndex &&
        prev.stepSecondsLeft === nextUi.stepSecondsLeft &&
        prev.totalElapsedSeconds === nextUi.totalElapsedSeconds &&
        prev.slideKey === nextUi.slideKey
      ) {
        return prev;
      }
      return nextUi;
    });
  }, [scaledSteps]);

  // Web Worker + visibility / focus / pageshow resync + Wake Lock
  useEffect(() => {
    const worker = createTimerWorker(() => {
      syncFromClock();
    }, 200);
    workerRef.current = worker;

    if (timerRef.current.status === 'running') {
      worker.start();
      void requestWakeLock();
    }

    const handleResync = () => {
      syncFromClock();
      if (
        document.visibilityState === 'visible' &&
        timerRef.current.status === 'running'
      ) {
        void requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleResync);
    window.addEventListener('focus', handleResync);
    window.addEventListener('pageshow', handleResync);

    return () => {
      document.removeEventListener('visibilitychange', handleResync);
      window.removeEventListener('focus', handleResync);
      window.removeEventListener('pageshow', handleResync);
      worker.terminate();
      workerRef.current = null;
      void releaseWakeLock();
    };
  }, [syncFromClock]);

  const start = useCallback(() => {
    sound.unlock();
    const cur = timerRef.current;
    if (cur.status === 'running') return;

    const now = Date.now();
    let next: InternalTimerState;

    if (cur.status === 'completed') {
      const firstDurMs = (scaledSteps[0]?.duration || 10) * 1000;
      slideKeyRef.current = 0;
      next = {
        recipeId,
        stepsSignature,
        status: 'running',
        currentStepIndex: 0,
        remainingMs: firstDurMs,
        stepEndTime: now + firstDurMs,
        lastUpdatedAt: now,
      };
    } else {
      const remaining = Math.max(100, cur.remainingMs);
      next = {
        ...cur,
        status: 'running',
        remainingMs: remaining,
        stepEndTime: now + remaining,
        lastUpdatedAt: now,
      };
    }

    timerRef.current = next;
    persistState(next);
    setUi(toUiSnapshot(next, scaledSteps, slideKeyRef.current));
    workerRef.current?.start();
    void requestWakeLock();
  }, [recipeId, scaledSteps, stepsSignature]);

  const pause = useCallback(() => {
    const cur = timerRef.current;
    if (cur.status !== 'running') return;

    const now = Date.now();
    const remainingMs =
      cur.stepEndTime !== null ? Math.max(0, cur.stepEndTime - now) : cur.remainingMs;

    const next: InternalTimerState = {
      ...cur,
      status: 'paused',
      remainingMs,
      stepEndTime: null,
      lastUpdatedAt: now,
    };

    timerRef.current = next;
    persistState(next);
    setUi(toUiSnapshot(next, scaledSteps, slideKeyRef.current));
    workerRef.current?.stop();
    void releaseWakeLock();
  }, [scaledSteps]);

  const reset = useCallback(() => {
    const firstDurMs = (scaledSteps[0]?.duration || 10) * 1000;
    slideKeyRef.current = 0;
    lastBeepRef.current = '';

    const next: InternalTimerState = {
      recipeId,
      stepsSignature,
      status: 'idle',
      currentStepIndex: 0,
      remainingMs: firstDurMs,
      stepEndTime: null,
      lastUpdatedAt: Date.now(),
    };

    timerRef.current = next;
    clearPersistedBrewTimer();
    setUi(toUiSnapshot(next, scaledSteps, 0));
    workerRef.current?.stop();
    void releaseWakeLock();
  }, [recipeId, scaledSteps, stepsSignature]);

  const togglePlayPause = useCallback(() => {
    const cur = timerRef.current;
    if (cur.status === 'completed') {
      reset();
    } else if (cur.status === 'running') {
      pause();
    } else {
      start();
    }
  }, [pause, reset, start]);

  const jumpToStep = useCallback(
    (newIndex: number) => {
      if (newIndex < 0 || newIndex >= scaledSteps.length) return;

      const now = Date.now();
      const cur = timerRef.current;
      const durMs = (scaledSteps[newIndex]?.duration || 10) * 1000;
      const isRunningNow = cur.status === 'running';

      slideKeyRef.current += 1;
      lastBeepRef.current = '';

      const next: InternalTimerState = {
        ...cur,
        status: cur.status === 'completed' ? 'paused' : cur.status,
        currentStepIndex: newIndex,
        remainingMs: durMs,
        stepEndTime: isRunningNow ? now + durMs : null,
        lastUpdatedAt: now,
      };

      timerRef.current = next;
      persistState(next);
      setUi(toUiSnapshot(next, scaledSteps, slideKeyRef.current));
    },
    [scaledSteps]
  );

  const skipNextStep = useCallback(() => {
    const cur = timerRef.current;
    if (cur.currentStepIndex < scaledSteps.length - 1) {
      jumpToStep(cur.currentStepIndex + 1);
    }
  }, [jumpToStep, scaledSteps.length]);

  const getLiveTiming = useCallback((): LiveTimingSnapshot => {
    const cur = timerRef.current;
    const totalBrewMs = computeTotalBrewSeconds(scaledSteps) * 1000;
    const stepDurationMs = (scaledSteps[cur.currentStepIndex]?.duration || 1) * 1000;

    let stepRemainingMs = cur.remainingMs;
    if (cur.status === 'running' && cur.stepEndTime !== null) {
      stepRemainingMs = Math.max(0, cur.stepEndTime - Date.now());
    } else if (cur.status === 'completed') {
      stepRemainingMs = 0;
    }

    const completedMs = getCompletedStepsDurationMs(scaledSteps, cur.currentStepIndex);
    const totalElapsedMs =
      cur.status === 'completed'
        ? totalBrewMs
        : Math.min(totalBrewMs, completedMs + Math.max(0, stepDurationMs - stepRemainingMs));

    return {
      status: cur.status,
      currentStepIndex: cur.currentStepIndex,
      stepRemainingMs,
      stepDurationMs,
      totalElapsedMs,
      totalBrewMs,
    };
  }, [scaledSteps]);

  return {
    status: ui.status,
    isRunning: ui.status === 'running',
    isCompleted: ui.status === 'completed',
    currentStepIndex: ui.currentStepIndex,
    stepSecondsLeft: ui.stepSecondsLeft,
    totalElapsedSeconds: ui.totalElapsedSeconds,
    totalBrewSeconds: ui.totalBrewSeconds,
    slideKey: ui.slideKey,
    start,
    pause,
    reset,
    togglePlayPause,
    jumpToStep,
    skipNextStep,
    getLiveTiming,
  };
}
