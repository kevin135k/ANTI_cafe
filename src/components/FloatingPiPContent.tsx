import React from 'react';
import { Play, Pause, SkipForward, RotateCcw } from 'lucide-react';
import type { TimerStatus } from '../hooks/useBrewTimer';

export interface FloatingPiPContentProps {
  recipeName: string;
  status: TimerStatus;
  currentStepIndex: number;
  totalSteps: number;
  stepSecondsLeft: number;
  totalElapsedSeconds: number;
  totalBrewSeconds: number;
  nowLabel: string;
  nextLabel: string;
  targetWeight: number;
  totalWater: number;
  onTogglePlayPause: () => void;
  onSkipNext: () => void;
  onReset: () => void;
}

function formatTime(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const FloatingPiPContent: React.FC<FloatingPiPContentProps> = ({
  recipeName,
  status,
  currentStepIndex,
  totalSteps,
  stepSecondsLeft,
  totalElapsedSeconds,
  totalBrewSeconds,
  nowLabel,
  nextLabel,
  targetWeight,
  totalWater,
  onTogglePlayPause,
  onSkipNext,
  onReset,
}) => {
  const isRunning = status === 'running';
  const isCompleted = status === 'completed';
  const overallPercent = Math.min(
    100,
    Math.max(0, (totalElapsedSeconds / Math.max(1, totalBrewSeconds)) * 100)
  );
  const isLastStep = currentStepIndex >= totalSteps - 1;

  return (
    <div className="w-full h-screen bg-[var(--bg-primary)] text-[var(--text-main)] flex flex-col justify-between p-3 select-none overflow-hidden box-border">
      {/* Top Row: Recipe Name & Step Badge */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold truncate text-[var(--text-main)]">
          {recipeName}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[var(--bg-card-sub)] border border-[var(--border-color)] text-[var(--accent-coffee)]">
            {currentStepIndex + 1}/{totalSteps}
          </span>
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
              isCompleted
                ? 'bg-emerald-500/20 text-emerald-400'
                : isRunning
                  ? 'bg-[var(--accent-coffee)]/20 text-[var(--accent-coffee)]'
                  : 'bg-[var(--bg-card-sub)] text-[var(--text-muted)]'
            }`}
          >
            {isCompleted ? 'DONE' : isRunning ? 'LIVE' : 'PAUSED'}
          </span>
        </div>
      </div>

      {/* Middle Row: Countdown + Now/Next + Weight */}
      <div className="flex items-center justify-between gap-3 my-1">
        <div className="flex flex-col">
          <span className="font-mono tabular-nums text-4xl font-semibold leading-none tracking-tight text-[var(--text-main)]">
            {formatTime(stepSecondsLeft)}
          </span>
          <span className="font-mono tabular-nums text-[10px] text-[var(--text-muted)] mt-1">
            {formatTime(totalElapsedSeconds)} / {formatTime(totalBrewSeconds)}
          </span>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-0.5 text-left">
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono font-bold px-1 py-0.5 rounded bg-[var(--accent-coffee)]/15 text-[var(--accent-coffee)] shrink-0">
              NOW
            </span>
            <span className="text-xs font-bold text-[var(--text-main)] truncate">
              {nowLabel}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-[var(--bg-card-sub)] border border-[var(--border-color)] text-[var(--text-muted)] shrink-0">
              NEXT
            </span>
            <span className="text-[11px] text-[var(--text-muted)] truncate">
              {nextLabel}
            </span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono tabular-nums">
            目標:{' '}
            <span className="text-[var(--accent-coffee)] font-bold">
              {targetWeight}g
            </span>{' '}
            / {totalWater}g
          </div>
        </div>
      </div>

      {/* Overall Progress Bar */}
      <div className="w-full h-1.5 bg-[var(--bg-card-sub)] rounded-full overflow-hidden border border-[var(--border-color)]">
        <div
          className="h-full bg-[var(--accent-coffee)] transition-all duration-200"
          style={{ width: `${overallPercent}%` }}
        />
      </div>

      {/* Bottom Interactive Controls */}
      <div className="flex items-center justify-between gap-2 pt-1.5">
        <button
          type="button"
          onClick={onTogglePlayPause}
          className="flex-1 py-1.5 px-3 rounded-xl liquid-glass text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {isCompleted ? (
            <>
              <RotateCcw size={13} />
              <span>再沖一次</span>
            </>
          ) : isRunning ? (
            <>
              <Pause size={13} fill="currentColor" />
              <span>暫停</span>
            </>
          ) : (
            <>
              <Play size={13} fill="currentColor" />
              <span>繼續</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onSkipNext}
          disabled={isLastStep || isCompleted}
          className="py-1.5 px-2.5 rounded-xl liquid-glass-secondary text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          aria-label="下一步"
          title="下一步"
        >
          <SkipForward size={13} />
        </button>

        <button
          type="button"
          onClick={onReset}
          className="py-1.5 px-2.5 rounded-xl liquid-glass-secondary text-xs font-medium flex items-center justify-center cursor-pointer"
          aria-label="重設"
          title="重設"
        >
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  );
};
