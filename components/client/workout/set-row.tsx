'use client'

import {
  useState,
  useRef,
  useCallback,
  useEffect,
  type KeyboardEvent,
} from 'react'
import { Check, Trophy, Undo2, Trash2 }    from 'lucide-react'
import { Button }                           from '@/components/ui/button'
import { Badge }                            from '@/components/ui/badge'
import { cn }                               from '@/lib/utils'
import { setInputSchema }                   from '@/schemas/workout.schema'
import { detectClientPRs, prDeltaLabel }    from '@/lib/pr-detection'
import { useWorkoutSession }                from '@/contexts/workout-session.context'
import type { LiveSet }                     from '@/contexts/workout-session.context'
import type { PersonalRecord }              from '@/types/database.types'
import type { LastSessionSet }              from '@/hooks/use-exercise-history'

// ---------------------------------------------------------------------------
// Set type cycling order
// ---------------------------------------------------------------------------
const SET_TYPE_CYCLE = ['normal', 'warmup', 'dropset', 'failure'] as const
type SetTypeCycle = (typeof SET_TYPE_CYCLE)[number]

const SET_TYPE_LABEL: Record<SetTypeCycle, string> = {
  normal:  'W',  // Working set
  warmup:  '🔥',
  dropset: 'D',
  failure: 'F',
}

const SET_TYPE_COLOURS: Record<SetTypeCycle, string> = {
  normal:  'bg-zinc-700 text-zinc-300',
  warmup:  'bg-amber-900/60 text-amber-400',
  dropset: 'bg-violet-900/60 text-violet-400',
  failure: 'bg-red-900/60 text-red-400',
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface SetRowProps {
  set:                LiveSet
  exerciseTempId:     string
  exerciseId:         string
  lastSessionSets:    LastSessionSet[]
  personalRecords:    PersonalRecord[]
  isLastSet:          boolean
}

// ---------------------------------------------------------------------------
// SetRow
// ---------------------------------------------------------------------------

export function SetRow({
  set,
  exerciseTempId,
  exerciseId,
  lastSessionSets,
  personalRecords,
  isLastSet,
}: SetRowProps) {
  const { dispatch } = useWorkoutSession()

  // Local controlled state for inputs — only flushed to context on blur or complete
  const [weight, setWeight] = useState(set.weight_kg)
  const [reps,   setReps]   = useState(set.reps)
  const [rpe,    setRpe]    = useState(set.rpe)

  // Keep local state in sync if context value changes externally (e.g. undo)
  useEffect(() => { setWeight(set.weight_kg) }, [set.weight_kg])
  useEffect(() => { setReps(set.reps) },         [set.reps])
  useEffect(() => { setRpe(set.rpe) },           [set.rpe])

  // Field validation state
  const [errors, setErrors] = useState<Partial<Record<'weight_kg' | 'reps' | 'rpe', string>>>({})

  // PR flash animation
  const [showPrFlash, setShowPrFlash] = useState(false)

  const weightRef = useRef<HTMLInputElement>(null)
  const repsRef   = useRef<HTMLInputElement>(null)

  // ── Corresponding last-session set (by set_number) ──
  const lastSet = lastSessionSets.find(s => s.set_number === set.set_number)

  // ── Validate inputs ──────────────────────────────────────────────────────────

  const validate = useCallback((): boolean => {
    const result = setInputSchema.safeParse({ weight_kg: weight, reps, rpe })
    if (!result.success) {
      const fieldErrors: typeof errors = {}
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof typeof fieldErrors
        if (field) fieldErrors[field] = issue.message
      }
      setErrors(fieldErrors)
      return false
    }
    setErrors({})
    return true
  }, [weight, reps, rpe])

  // ── Flush input change to context on blur ──────────────────────────────────

  const handleBlur = useCallback(
    (field: 'weight_kg' | 'reps' | 'rpe', value: string) => {
      dispatch({
        type:    'UPDATE_SET',
        payload: { exerciseTempId, setTempId: set.tempId, field, value },
      })
    },
    [dispatch, exerciseTempId, set.tempId],
  )

  // ── Complete set ──────────────────────────────────────────────────────────────

  const handleComplete = useCallback(() => {
    if (!validate()) return

    dispatch({
      type:    'COMPLETE_SET',
      payload: {
        exerciseTempId,
        setTempId: set.tempId,
        weight_kg: weight,
        reps,
        rpe,
      },
    })

    // Client-side PR detection
    const weightNum = Number(weight)
    const repsNum   = Number(reps)

    if (weightNum > 0 && repsNum > 0) {
      const prs = detectClientPRs(exerciseId, weightNum, repsNum, personalRecords)
      if (prs.length > 0) {
        dispatch({ type: 'MARK_SET_PR', payload: { exerciseTempId, setTempId: set.tempId } })
        setShowPrFlash(true)
        setTimeout(() => setShowPrFlash(false), 1500)
      }
      // Trigger rest timer via parent block — dispatched from ExerciseBlock
    }
  }, [validate, dispatch, exerciseTempId, set.tempId, weight, reps, rpe, exerciseId, personalRecords])

  // ── Uncomplete set ────────────────────────────────────────────────────────────

  const handleUncomplete = useCallback(() => {
    dispatch({ type: 'UNCOMPLETE_SET', payload: { exerciseTempId, setTempId: set.tempId } })
  }, [dispatch, exerciseTempId, set.tempId])

  // ── Remove set ────────────────────────────────────────────────────────────────

  const handleRemove = useCallback(() => {
    dispatch({ type: 'REMOVE_SET', payload: { exerciseTempId, setTempId: set.tempId } })
  }, [dispatch, exerciseTempId, set.tempId])

  // ── Cycle set type ────────────────────────────────────────────────────────────

  const handleCycleType = useCallback(() => {
    const current = set.set_type as SetTypeCycle
    const nextIdx = (SET_TYPE_CYCLE.indexOf(current) + 1) % SET_TYPE_CYCLE.length
    const next    = SET_TYPE_CYCLE[nextIdx]
    dispatch({ type: 'UPDATE_SET', payload: { exerciseTempId, setTempId: set.tempId, field: 'set_type', value: next } })
  }, [dispatch, exerciseTempId, set.tempId, set.set_type])

  // ── Enter key moves focus weight → reps → complete ────────────────────────────

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>, next: 'reps' | 'complete') => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      if (next === 'reps')    repsRef.current?.focus()
      if (next === 'complete') handleComplete()
    },
    [handleComplete],
  )

  // ── Layout ────────────────────────────────────────────────────────────────────

  const isCompleted = set.is_completed
  const isPR        = set.is_pr

  return (
    <div
      className={cn(
        'relative flex items-center gap-2 rounded-xl px-3 py-2 transition-all duration-300',
        isCompleted
          ? isPR
            ? 'bg-amber-500/10 ring-1 ring-amber-500/40'
            : 'bg-green-500/10 ring-1 ring-green-500/30'
          : 'bg-zinc-900/60',
        showPrFlash && 'animate-[pr-flash_0.6s_ease-out]',
      )}
    >
      {/* Set type badge — tap to cycle */}
      <button
        type="button"
        onClick={handleCycleType}
        disabled={isCompleted}
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
          'transition-colors',
          SET_TYPE_COLOURS[set.set_type as SetTypeCycle],
          isCompleted && 'opacity-60 cursor-default',
        )}
        aria-label={`Set type: ${set.set_type}. Tap to change.`}
      >
        {SET_TYPE_LABEL[set.set_type as SetTypeCycle] ?? set.set_number}
      </button>

      {/* Set number */}
      <span className="w-5 shrink-0 text-center text-sm font-semibold text-zinc-400">
        {set.set_number}
      </span>

      {/* Weight input */}
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-1">
          <input
            ref={weightRef}
            type="number"
            inputMode="decimal"
            placeholder="—"
            value={weight}
            disabled={isCompleted}
            onChange={e => setWeight(e.target.value)}
            onBlur={e => handleBlur('weight_kg', e.target.value)}
            onKeyDown={e => handleKeyDown(e, 'reps')}
            aria-label={`Set ${set.set_number} weight`}
            className={cn(
              'h-9 w-full rounded-lg border bg-zinc-800/80 px-2 text-center text-sm font-semibold tabular-nums text-white',
              'placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-green-500',
              'disabled:opacity-60 disabled:cursor-default',
              errors.weight_kg ? 'border-red-500' : 'border-zinc-700',
            )}
          />
          <span className="shrink-0 text-xs text-zinc-500">kg</span>
        </div>
        {/* Last session reference */}
        {lastSet?.weight_kg != null && (
          <span className="mt-0.5 text-center text-[10px] text-zinc-600">
            {lastSet.weight_kg} kg
          </span>
        )}
      </div>

      {/* Reps input */}
      <div className="flex flex-1 flex-col">
        <input
          ref={repsRef}
          type="number"
          inputMode="numeric"
          placeholder="—"
          value={reps}
          disabled={isCompleted}
          onChange={e => setReps(e.target.value)}
          onBlur={e => handleBlur('reps', e.target.value)}
          onKeyDown={e => handleKeyDown(e, 'complete')}
          aria-label={`Set ${set.set_number} reps`}
          className={cn(
            'h-9 w-full rounded-lg border bg-zinc-800/80 px-2 text-center text-sm font-semibold tabular-nums text-white',
            'placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-green-500',
            'disabled:opacity-60 disabled:cursor-default',
            errors.reps ? 'border-red-500' : 'border-zinc-700',
          )}
        />
        {lastSet?.reps != null && (
          <span className="mt-0.5 text-center text-[10px] text-zinc-600">
            {lastSet.reps} reps
          </span>
        )}
      </div>

      {/* Complete / Undo button */}
      {isCompleted ? (
        <div className="flex items-center gap-1">
          {isPR && (
            <Trophy className="h-4 w-4 text-amber-400" aria-label="Personal record" />
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleUncomplete}
            className="h-9 w-9 shrink-0 text-zinc-500 hover:text-zinc-300"
            aria-label="Undo completed set"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          size="icon"
          onClick={handleComplete}
          className={cn(
            'h-9 w-9 shrink-0 rounded-xl',
            'bg-zinc-700 hover:bg-green-500 text-zinc-300 hover:text-white',
            'transition-colors duration-200',
          )}
          aria-label={`Complete set ${set.set_number}`}
        >
          <Check className="h-5 w-5" strokeWidth={3} />
        </Button>
      )}

      {/* Swipe-to-delete: visible only on last empty set */}
      {!isCompleted && isLastSet && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleRemove}
          className="h-9 w-9 shrink-0 text-zinc-700 hover:text-red-500"
          aria-label="Remove set"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}

      {/* Validation error tooltip */}
      {(errors.weight_kg || errors.reps) && (
        <div
          className="absolute -bottom-5 left-0 right-0 text-center text-[10px] text-red-400"
          role="alert"
        >
          {errors.weight_kg ?? errors.reps}
        </div>
      )}
    </div>
  )
}
