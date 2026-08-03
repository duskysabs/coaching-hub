'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, Plus, Trash2, GripVertical, Clock } from 'lucide-react'

import { Button }  from '@/components/ui/button'
import { Badge }   from '@/components/ui/badge'
import { cn }      from '@/lib/utils'

import { SetRow }                         from './set-row'
import { useWorkoutSession }              from '@/contexts/workout-session.context'
import type { LiveExerciseBlock }         from '@/contexts/workout-session.context'
import { useExerciseLastSession }         from '@/hooks/use-exercise-history'
import { usePersonalRecordsForExercise }  from '@/hooks/use-personal-records'
import { formatWeight, formatReps }       from '@/lib/fitness-formulas'

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface ExerciseBlockProps {
  block:          LiveExerciseBlock
  isFirst:        boolean
  isLast:         boolean
  /** Called when a set is completed so the parent can start the rest timer */
  onSetCompleted: (exerciseTempId: string, restSeconds: number) => void
}

// ---------------------------------------------------------------------------
// ExerciseBlock
// ---------------------------------------------------------------------------

export function ExerciseBlock({ block, isFirst, isLast, onSetCompleted }: ExerciseBlockProps) {
  const { dispatch }                                       = useWorkoutSession()
  const [isCollapsed, setIsCollapsed]                      = useState(false)

  // Fetch last session data and PRs in parallel
  const { data: lastSessionSets = [], isLoading: lastLoading } =
    useExerciseLastSession(block.exercise_id)
  const { data: personalRecords = [] } =
    usePersonalRecordsForExercise(block.exercise_id)

  // Track the previous completed set count so we can fire the rest timer
  // exactly once per new completion
  const prevCompletedCount = useRef(block.sets.filter(s => s.is_completed).length)

  useEffect(() => {
    const currentCompleted = block.sets.filter(s => s.is_completed).length
    if (currentCompleted > prevCompletedCount.current) {
      onSetCompleted(block.tempId, block.rest_seconds)
    }
    prevCompletedCount.current = currentCompleted
  }, [block.sets, block.tempId, block.rest_seconds, onSetCompleted])

  // Derived
  const completedCount = block.sets.filter(s => s.is_completed).length
  const totalSets      = block.sets.length
  const allDone        = completedCount === totalSets && totalSets > 0

  // Last session best: max weight × reps row
  const lastBest = lastSessionSets.length > 0
    ? lastSessionSets.reduce((best, s) => {
        const vol = (s.weight_kg ?? 0) * (s.reps ?? 0)
        const bestVol = (best.weight_kg ?? 0) * (best.reps ?? 0)
        return vol > bestVol ? s : best
      })
    : null

  const handleAddSet = useCallback(() => {
    dispatch({ type: 'ADD_SET', payload: { exerciseTempId: block.tempId } })
  }, [dispatch, block.tempId])

  const handleRemoveBlock = useCallback(() => {
    dispatch({ type: 'REMOVE_EXERCISE', payload: { tempId: block.tempId } })
  }, [dispatch, block.tempId])

  const handleMoveUp = useCallback(() => {
    dispatch({ type: 'MOVE_EXERCISE_UP', payload: { tempId: block.tempId } })
  }, [dispatch, block.tempId])

  const handleMoveDown = useCallback(() => {
    dispatch({ type: 'MOVE_EXERCISE_DOWN', payload: { tempId: block.tempId } })
  }, [dispatch, block.tempId])

  return (
    <div
      className={cn(
        'rounded-2xl border bg-zinc-900 transition-all',
        allDone ? 'border-green-500/30' : 'border-zinc-800',
      )}
    >
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-start gap-2 px-4 pt-4 pb-2">

        {/* Reorder grip + controls */}
        <div className="flex flex-col items-center gap-0.5 pt-0.5">
          <button
            type="button"
            onClick={handleMoveUp}
            disabled={isFirst}
            className="text-zinc-700 hover:text-zinc-400 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            aria-label="Move exercise up"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <GripVertical className="h-4 w-4 text-zinc-700" aria-hidden />
          <button
            type="button"
            onClick={handleMoveDown}
            disabled={isLast}
            className="text-zinc-700 hover:text-zinc-400 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            aria-label="Move exercise down"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Exercise info */}
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold text-white">
            {block.exercise_name}
          </h3>

          {/* Muscle group badges */}
          <div className="mt-1 flex flex-wrap gap-1">
            {block.muscle_groups.slice(0, 3).map(mg => (
              <Badge
                key={mg}
                variant="outline"
                className="border-zinc-700 bg-zinc-800/50 px-1.5 py-0 text-[10px] text-zinc-400"
              >
                {mg}
              </Badge>
            ))}
            {block.equipment && (
              <Badge
                variant="outline"
                className="border-zinc-700 bg-zinc-800/50 px-1.5 py-0 text-[10px] text-zinc-500"
              >
                {block.equipment}
              </Badge>
            )}
          </div>

          {/* Last session reference */}
          {!lastLoading && lastBest && (
            <p className="mt-1.5 text-xs text-zinc-500">
              <span className="text-zinc-600">Last: </span>
              {formatWeight(lastBest.weight_kg)} kg × {formatReps(lastBest.reps)} reps
              {lastBest.is_pr && ' 🏆'}
            </p>
          )}
        </div>

        {/* Progress pill + collapse toggle */}
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
              allDone
                ? 'bg-green-500/20 text-green-400'
                : 'bg-zinc-800 text-zinc-400',
            )}
          >
            {completedCount}/{totalSets}
          </span>

          <button
            type="button"
            onClick={() => setIsCollapsed(c => !c)}
            className="text-zinc-600 hover:text-zinc-300 transition-colors"
            aria-label={isCollapsed ? 'Expand exercise' : 'Collapse exercise'}
            aria-expanded={!isCollapsed}
          >
            {isCollapsed
              ? <ChevronDown className="h-5 w-5" />
              : <ChevronUp   className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* ── Set list ────────────────────────────────────────────────────────── */}
      {!isCollapsed && (
        <div className="px-3 pb-3">
          {/* Column headers */}
          <div className="mb-1.5 flex items-center gap-2 px-1">
            <span className="w-7 shrink-0" />        {/* type badge */}
            <span className="w-5 shrink-0 text-center text-[10px] font-medium uppercase tracking-widest text-zinc-600">#</span>
            <span className="flex-1 text-center text-[10px] font-medium uppercase tracking-widest text-zinc-600">KG</span>
            <span className="flex-1 text-center text-[10px] font-medium uppercase tracking-widest text-zinc-600">Reps</span>
            <span className="w-9 shrink-0" />        {/* complete btn */}
            <span className="w-9 shrink-0" />        {/* delete btn placeholder */}
          </div>

          <div className="flex flex-col gap-2">
            {block.sets.map((set, idx) => (
              <SetRow
                key={set.tempId}
                set={set}
                exerciseTempId={block.tempId}
                exerciseId={block.exercise_id}
                lastSessionSets={lastSessionSets}
                personalRecords={personalRecords}
                isLastSet={idx === block.sets.length - 1}
              />
            ))}
          </div>

          {/* Add set */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleAddSet}
            className="mt-2 w-full text-zinc-500 hover:text-green-400 hover:bg-green-500/10"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add set
          </Button>

          {/* Rest time indicator + remove exercise */}
          <div className="mt-1 flex items-center justify-between px-1">
            <div className="flex items-center gap-1 text-[11px] text-zinc-600">
              <Clock className="h-3 w-3" />
              <span>{block.rest_seconds}s rest</span>
            </div>
            <button
              type="button"
              onClick={handleRemoveBlock}
              className="flex items-center gap-1 text-[11px] text-zinc-700 hover:text-red-500 transition-colors"
              aria-label="Remove exercise from session"
            >
              <Trash2 className="h-3 w-3" />
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
