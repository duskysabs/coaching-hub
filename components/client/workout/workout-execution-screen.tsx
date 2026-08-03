'use client'

// =============================================================================
// WorkoutExecutionScreen
// The full-page live workout logger.  Consumed by app/(client)/workouts/log/page.tsx.
//
// Responsibilities:
//   • Render WorkoutHeader (sticky)
//   • Render the list of ExerciseBlocks
//   • Trigger rest timer via context dispatch after each set completion
//   • Render RestTimer overlay
//   • Float an "Add Exercise" FAB at the bottom
//   • Orchestrate AddExerciseSheet and FinishSessionSheet
//   • Show the "Start session" name prompt when status === 'idle'
// =============================================================================

import { useState, useCallback }  from 'react'
import { useRouter }              from 'next/navigation'
import { Plus, Dumbbell }         from 'lucide-react'
import { useForm }                from 'react-hook-form'
import { zodResolver }            from '@hookform/resolvers/zod'

import { Button }   from '@/components/ui/button'
import { Input }    from '@/components/ui/input'
import { Label }    from '@/components/ui/label'
import { cn }       from '@/lib/utils'

import { WorkoutHeader }      from './workout-header'
import { ExerciseBlock }      from './exercise-block'
import { RestTimer }          from './rest-timer'
import { AddExerciseSheet }   from './add-exercise-sheet'
import { FinishSessionSheet } from './finish-session-sheet'

import { useWorkoutSession }   from '@/contexts/workout-session.context'
import type { TemplateWithExercises } from '@/types'

import {
  startSessionSchema,
  type StartSessionFormValues,
} from '@/schemas/workout.schema'

// ---------------------------------------------------------------------------
// Props — page passes optional pre-resolved template data
// ---------------------------------------------------------------------------

interface WorkoutExecutionScreenProps {
  template?:           TemplateWithExercises | null
  assignedProgramId?:  string | null
  programDayId?:       string | null
  defaultName?:        string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function WorkoutExecutionScreen({
  template,
  assignedProgramId,
  programDayId,
  defaultName,
}: WorkoutExecutionScreenProps) {
  const router = useRouter()

  const {
    state,
    dispatch,
    elapsedSeconds,
    totalVolumeKg,
    completedSetsCount,
    totalSetsCount,
  } = useWorkoutSession()

  const [addSheetOpen,    setAddSheetOpen]    = useState(false)
  const [finishSheetOpen, setFinishSheetOpen] = useState(false)

  // ── Start session name form (shown when status === 'idle') ─────────────────
  const {
    register,
    handleSubmit,
    formState: { errors: formErrors },
  } = useForm<StartSessionFormValues>({
    resolver:      zodResolver(startSessionSchema),
    defaultValues: { name: defaultName ?? '' },
  })

  const handleStartSession = useCallback(
    (values: StartSessionFormValues) => {
      if (template) {
        dispatch({
          type:    'INIT_FROM_TEMPLATE',
          payload: {
            name:                values.name,
            assigned_program_id: assignedProgramId ?? null,
            program_day_id:      programDayId      ?? null,
            template,
          },
        })
      } else {
        dispatch({
          type:    'INIT_EMPTY',
          payload: {
            name:                values.name,
            assigned_program_id: assignedProgramId ?? null,
            program_day_id:      programDayId      ?? null,
          },
        })
      }
    },
    [dispatch, template, assignedProgramId, programDayId],
  )

  // ── Rest timer trigger from ExerciseBlock ──────────────────────────────────
  const handleSetCompleted = useCallback(
    (exerciseTempId: string, restSeconds: number) => {
      if (restSeconds > 0) {
        dispatch({
          type:    'START_REST_TIMER',
          payload: { duration_seconds: restSeconds, exercise_temp_id: exerciseTempId },
        })
      }
    },
    [dispatch],
  )

  // ── Discard confirmation ───────────────────────────────────────────────────
  const handleDiscard = useCallback(() => {
    const confirmed = window.confirm('Discard this session? All progress will be lost.')
    if (confirmed) {
      dispatch({ type: 'DISCARD' })
      router.push('/client/workouts')
    }
  }, [dispatch, router])

  // ── "Idle" state — show name prompt ───────────────────────────────────────
  if (state.status === 'idle') {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-zinc-950 px-6">
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-900">
              <Dumbbell className="h-8 w-8 text-green-400" />
            </div>
            <h1 className="text-2xl font-bold text-white">Start Workout</h1>
            {template && (
              <p className="mt-1 text-sm text-zinc-500">
                Based on: <span className="text-zinc-300">{template.name}</span>
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit(handleStartSession)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="session-name" className="text-zinc-300">
                Session Name
              </Label>
              <Input
                id="session-name"
                placeholder={template?.name ?? 'My Workout'}
                {...register('name')}
                className="border-zinc-700 bg-zinc-900 text-white placeholder:text-zinc-600
                           focus-visible:ring-green-500"
                autoFocus
              />
              {formErrors.name && (
                <p className="text-xs text-red-400">{formErrors.name.message}</p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full bg-green-500 font-bold text-black hover:bg-green-400"
            >
              Start Session
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={() => router.back()}
              className="w-full text-zinc-600 hover:text-zinc-300"
            >
              Cancel
            </Button>
          </form>
        </div>
      </div>
    )
  }

  // ── Active / finishing state ───────────────────────────────────────────────
  return (
    <div className="relative flex min-h-svh flex-col bg-zinc-950">
      {/* Sticky header */}
      <WorkoutHeader
        sessionName={state.name}
        elapsedSeconds={elapsedSeconds}
        totalVolumeKg={totalVolumeKg}
        completedSetsCount={completedSetsCount}
        totalSetsCount={totalSetsCount}
        onFinish={() => dispatch({ type: 'MARK_FINISHING' })}
        onDiscard={handleDiscard}
      />

      {/* Exercise blocks */}
      <main className="flex flex-1 flex-col gap-4 px-4 py-4 pb-32">
        {state.exercise_blocks.length === 0 && (
          <EmptyState onAdd={() => setAddSheetOpen(true)} />
        )}

        {state.exercise_blocks.map((block, idx) => (
          <ExerciseBlock
            key={block.tempId}
            block={block}
            isFirst={idx === 0}
            isLast={idx === state.exercise_blocks.length - 1}
            onSetCompleted={handleSetCompleted}
          />
        ))}
      </main>

      {/* Floating "Add Exercise" button */}
      <div
        className={cn(
          'fixed bottom-0 left-0 right-0 flex justify-center pb-6 pt-3',
          // Shift up when rest timer is active
          state.rest_timer ? 'translate-y-[-220px]' : 'translate-y-0',
          'transition-transform duration-300 pointer-events-none',
        )}
      >
        <Button
          type="button"
          onClick={() => setAddSheetOpen(true)}
          className={cn(
            'pointer-events-auto h-12 rounded-full px-6 font-semibold shadow-xl',
            'bg-zinc-800 text-white border border-zinc-700',
            'hover:bg-zinc-700 active:scale-95 transition-all duration-150',
          )}
        >
          <Plus className="mr-2 h-4 w-4" />
          Add Exercise
        </Button>
      </div>

      {/* Rest timer overlay */}
      <RestTimer />

      {/* Sheets */}
      <AddExerciseSheet
        open={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
      />

      <FinishSessionSheet
        open={state.status === 'finishing' || finishSheetOpen}
        elapsedSeconds={elapsedSeconds}
        onClose={() => {
          if (state.status === 'finishing') {
            // Revert from finishing back to active
            dispatch({ type: 'MARK_FINISHING' })
          }
          setFinishSheetOpen(false)
        }}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// EmptyState
// ---------------------------------------------------------------------------

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-20 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-zinc-900">
        <Dumbbell className="h-10 w-10 text-zinc-700" />
      </div>
      <div>
        <p className="text-lg font-semibold text-zinc-400">No exercises yet</p>
        <p className="mt-1 text-sm text-zinc-600">Add your first exercise to get started</p>
      </div>
      <Button
        onClick={onAdd}
        className="bg-green-500 font-semibold text-black hover:bg-green-400"
      >
        <Plus className="mr-2 h-4 w-4" />
        Add Exercise
      </Button>
    </div>
  )
}
