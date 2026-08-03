'use client'

import { useEffect, useRef }          from 'react'
import { X, Plus, SkipForward }       from 'lucide-react'
import { Button }                     from '@/components/ui/button'
import { cn }                         from '@/lib/utils'
import { formatDuration }             from '@/lib/fitness-formulas'
import { useWorkoutSession }          from '@/contexts/workout-session.context'

// ---------------------------------------------------------------------------
// SVG ring constants
// ---------------------------------------------------------------------------
const R           = 44          // circle radius
const STROKE      = 7
const CIRCUMFERENCE = 2 * Math.PI * R

// ---------------------------------------------------------------------------
// RestTimer
// Renders a fixed bottom overlay with a circular countdown ring.
// Appears automatically when rest_timer state is non-null.
// ---------------------------------------------------------------------------

export function RestTimer() {
  const { state, dispatch } = useWorkoutSession()
  const { rest_timer }      = state

  // Vibrate device when timer ends
  const prevRemaining = useRef<number | null>(null)
  useEffect(() => {
    if (!rest_timer) {
      if (prevRemaining.current !== null && prevRemaining.current > 0) {
        // Timer just finished — vibrate if supported
        if ('vibrate' in navigator) navigator.vibrate([200, 100, 200])
      }
      prevRemaining.current = null
      return
    }
    prevRemaining.current = rest_timer.remaining_seconds
  }, [rest_timer])

  if (!rest_timer) return null

  const { remaining_seconds, total_seconds } = rest_timer

  const progress       = Math.max(0, remaining_seconds / total_seconds)
  const strokeDashOffset = CIRCUMFERENCE * (1 - progress)
  const isUrgent       = remaining_seconds <= 10 && remaining_seconds > 0

  // Find the exercise name for context
  const block = state.exercise_blocks.find(b => b.tempId === rest_timer.exercise_temp_id)

  return (
    <div
      className={cn(
        'fixed bottom-0 left-0 right-0 z-50',
        'flex flex-col items-center gap-3 px-4 pb-safe-bottom pt-4',
        'rounded-t-2xl border-t border-zinc-800 bg-zinc-950/95 backdrop-blur-md',
        'shadow-[0_-8px_40px_rgba(0,0,0,0.6)]',
        'transition-transform duration-300',
      )}
    >
      {/* Drag handle */}
      <div className="h-1 w-10 rounded-full bg-zinc-700" />

      {/* Context label */}
      {block && (
        <p className="text-xs font-medium uppercase tracking-widest text-zinc-500">
          Rest — {block.exercise_name}
        </p>
      )}

      {/* Ring + time */}
      <div className="relative flex items-center justify-center">
        <svg width="120" height="120" viewBox="0 0 100 100" aria-hidden>
          {/* Track */}
          <circle
            cx={50}
            cy={50}
            r={R}
            fill="none"
            stroke="#27272a"
            strokeWidth={STROKE}
          />
          {/* Progress arc — rotated so it starts at 12 o'clock */}
          <circle
            cx={50}
            cy={50}
            r={R}
            fill="none"
            stroke={isUrgent ? '#ef4444' : '#22c55e'}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={strokeDashOffset}
            transform="rotate(-90 50 50)"
            className="transition-[stroke-dashoffset] duration-500 ease-linear"
            style={{ transition: 'stroke-dashoffset 0.5s linear, stroke 0.3s' }}
          />
        </svg>

        {/* Time text centred inside the ring */}
        <span
          className={cn(
            'absolute text-3xl font-bold tabular-nums tracking-tight',
            isUrgent ? 'text-red-400' : 'text-white',
          )}
          aria-live="polite"
          aria-label={`Rest timer: ${formatDuration(remaining_seconds)} remaining`}
        >
          {formatDuration(remaining_seconds)}
        </span>
      </div>

      {/* Controls */}
      <div className="flex w-full max-w-xs gap-2 pb-2">
        <Button
          variant="outline"
          size="sm"
          className="flex-1 border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
          onClick={() =>
            dispatch({ type: 'EXTEND_REST_TIMER', payload: { extra_seconds: 30 } })
          }
        >
          <Plus className="mr-1 h-3.5 w-3.5" />
          +30s
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="flex-1 border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
          onClick={() => dispatch({ type: 'STOP_REST_TIMER' })}
        >
          <SkipForward className="mr-1 h-3.5 w-3.5" />
          Skip
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-zinc-600 hover:text-zinc-300"
          onClick={() => dispatch({ type: 'STOP_REST_TIMER' })}
          aria-label="Dismiss timer"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
