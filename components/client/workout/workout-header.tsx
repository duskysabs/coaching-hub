'use client'

import { X, Flag, Weight }    from 'lucide-react'
import { Button }             from '@/components/ui/button'
import { cn }                 from '@/lib/utils'
import { formatDuration, formatWeight } from '@/lib/fitness-formulas'

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface WorkoutHeaderProps {
  sessionName:         string
  elapsedSeconds:      number
  totalVolumeKg:       number
  completedSetsCount:  number
  totalSetsCount:      number
  onFinish:            () => void
  onDiscard:           () => void
}

// ---------------------------------------------------------------------------
// WorkoutHeader
// Sticky top bar shown throughout the active session.
// Shows the running clock, cumulative volume, and set progress bar.
// ---------------------------------------------------------------------------

export function WorkoutHeader({
  sessionName,
  elapsedSeconds,
  totalVolumeKg,
  completedSetsCount,
  totalSetsCount,
  onFinish,
  onDiscard,
}: WorkoutHeaderProps) {
  const progress = totalSetsCount > 0 ? completedSetsCount / totalSetsCount : 0

  return (
    <header className="sticky top-0 z-40 w-full bg-zinc-950/95 backdrop-blur-md">
      {/* Progress bar */}
      <div className="h-0.5 w-full bg-zinc-800">
        <div
          className="h-full bg-green-500 transition-all duration-500 ease-out"
          style={{ width: `${progress * 100}%` }}
          role="progressbar"
          aria-valuenow={completedSetsCount}
          aria-valuemax={totalSetsCount}
          aria-label="Session progress"
        />
      </div>

      <div className="flex items-center gap-3 px-4 py-3">
        {/* Discard */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onDiscard}
          className="h-9 w-9 shrink-0 text-zinc-600 hover:text-red-500"
          aria-label="Discard session"
        >
          <X className="h-5 w-5" />
        </Button>

        {/* Centre — session name + stats */}
        <div className="flex flex-1 flex-col items-center gap-0.5">
          <p className="max-w-[180px] truncate text-xs font-semibold uppercase tracking-widest text-zinc-400">
            {sessionName}
          </p>

          <div className="flex items-center gap-3">
            {/* Elapsed timer */}
            <span
              className="font-mono text-xl font-bold tabular-nums text-white"
              aria-live="polite"
              aria-label={`Elapsed: ${formatDuration(elapsedSeconds)}`}
            >
              {formatDuration(elapsedSeconds)}
            </span>

            {/* Separator */}
            <span className="text-zinc-700">·</span>

            {/* Volume */}
            <span
              className={cn(
                'flex items-center gap-1 text-sm font-semibold tabular-nums',
                totalVolumeKg > 0 ? 'text-green-400' : 'text-zinc-600',
              )}
            >
              <Weight className="h-3.5 w-3.5" aria-hidden />
              {formatWeight(totalVolumeKg > 0 ? totalVolumeKg : null)} kg
            </span>
          </div>

          {/* Set fraction */}
          {totalSetsCount > 0 && (
            <p className="text-[10px] text-zinc-600">
              {completedSetsCount} / {totalSetsCount} sets
            </p>
          )}
        </div>

        {/* Finish */}
        <Button
          type="button"
          onClick={onFinish}
          size="sm"
          className={cn(
            'h-9 shrink-0 font-semibold transition-colors',
            completedSetsCount > 0
              ? 'bg-green-500 text-black hover:bg-green-400'
              : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700',
          )}
        >
          <Flag className="mr-1.5 h-4 w-4" />
          Finish
        </Button>
      </div>
    </header>
  )
}
