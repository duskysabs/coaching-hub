'use client'

import { useState, useTransition } from 'react'
import { useRouter }               from 'next/navigation'
import { Star, Trophy, Dumbbell, Clock, Weight } from 'lucide-react'
import { useForm }                 from 'react-hook-form'
import { zodResolver }             from '@hookform/resolvers/zod'

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet'
import { Button }   from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label }    from '@/components/ui/label'
import { cn }       from '@/lib/utils'

import {
  finishSessionSchema,
  type FinishSessionFormValues,
} from '@/schemas/workout.schema'
import {
  useWorkoutSession,
  serialiseSession,
}  from '@/contexts/workout-session.context'
import { saveWorkoutSession } from '@/actions/workout.actions'
import { formatDuration, formatWeight } from '@/lib/fitness-formulas'
import { useInvalidatePersonalRecords } from '@/hooks/use-personal-records'

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface FinishSessionSheetProps {
  open:           boolean
  elapsedSeconds: number
  onClose:        () => void
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function FinishSessionSheet({
  open,
  elapsedSeconds,
  onClose,
}: FinishSessionSheetProps) {
  const { state, dispatch, totalVolumeKg, completedSetsCount } = useWorkoutSession()
  const router           = useRouter()
  const [isPending, startTransition] = useTransition()
  const [saveError, setSaveError]    = useState<string | null>(null)
  const invalidatePRs = useInvalidatePersonalRecords()

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FinishSessionFormValues>({
    resolver: zodResolver(finishSessionSchema),
    defaultValues: { rating: null, notes: null },
  })

  const ratingValue = watch('rating')

  // Summary stats
  const exerciseCount = state.exercise_blocks.filter(
    b => b.sets.some(s => s.is_completed),
  ).length
  const prCount = state.exercise_blocks
    .flatMap(b => b.sets)
    .filter(s => s.is_pr).length

  // ── Save handler ───────────────────────────────────────────────────────────
  const onSubmit = (values: FinishSessionFormValues) => {
    startTransition(async () => {
      setSaveError(null)

      const payload = serialiseSession(
        state,
        new Date(),
        values.rating ?? null,
        values.notes  ?? null,
      )

      const result = await saveWorkoutSession(payload)

      if (result.error) {
        setSaveError(result.error)
        return
      }

      // Clear localStorage session
      dispatch({ type: 'DISCARD' })
      invalidatePRs()

      router.push(`/client/workouts/${result.data!.session_id}`)
    })
  }

  return (
    <Sheet open={open} onOpenChange={v => { if (!v && !isPending) onClose() }}>
      <SheetContent
        side="bottom"
        className="flex max-h-[92svh] flex-col rounded-t-2xl border-zinc-800 bg-zinc-950 pb-safe-bottom"
      >
        <SheetHeader>
          <SheetTitle className="text-white">Finish Workout?</SheetTitle>
          <SheetDescription className="text-zinc-500">
            {state.name}
          </SheetDescription>
        </SheetHeader>

        {/* Summary stats grid */}
        <div className="grid grid-cols-2 gap-3 py-2 sm:grid-cols-4">
          <StatCard
            icon={<Clock className="h-4 w-4 text-blue-400" />}
            label="Duration"
            value={formatDuration(elapsedSeconds)}
          />
          <StatCard
            icon={<Weight className="h-4 w-4 text-green-400" />}
            label="Volume"
            value={`${formatWeight(totalVolumeKg)} kg`}
          />
          <StatCard
            icon={<Dumbbell className="h-4 w-4 text-violet-400" />}
            label="Exercises"
            value={String(exerciseCount)}
          />
          <StatCard
            icon={<Trophy className="h-4 w-4 text-amber-400" />}
            label="New PRs"
            value={String(prCount)}
          />
        </div>

        {/* Sets completed label */}
        <p className="text-center text-sm text-zinc-500">
          {completedSetsCount} set{completedSetsCount !== 1 ? 's' : ''} completed
        </p>

        <form
          id="finish-session-form"
          onSubmit={handleSubmit(onSubmit)}
          className="flex flex-1 flex-col gap-4 overflow-y-auto"
        >
          {/* Star rating */}
          <div className="space-y-2">
            <Label className="text-zinc-300">How was this workout?</Label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setValue('rating', star === ratingValue ? null : star)}
                  aria-label={`Rate ${star} out of 5`}
                  className="transition-transform active:scale-90"
                >
                  <Star
                    className={cn(
                      'h-8 w-8 transition-colors',
                      ratingValue && star <= ratingValue
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-zinc-700',
                    )}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="session-notes" className="text-zinc-300">
              Notes <span className="text-zinc-600">(optional)</span>
            </Label>
            <Textarea
              id="session-notes"
              placeholder="How did you feel? Any notes for your coach…"
              rows={3}
              {...register('notes')}
              className="resize-none border-zinc-700 bg-zinc-900 text-white placeholder:text-zinc-600
                         focus-visible:ring-green-500"
            />
            {errors.notes && (
              <p className="text-xs text-red-400">{errors.notes.message}</p>
            )}
          </div>

          {saveError && (
            <p className="rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-400" role="alert">
              {saveError}
            </p>
          )}
        </form>

        <SheetFooter className="mt-4 flex flex-col gap-2 sm:flex-col">
          <Button
            type="submit"
            form="finish-session-form"
            disabled={isPending}
            className="w-full bg-green-500 text-black hover:bg-green-400 font-semibold"
          >
            {isPending ? 'Saving…' : 'Save Workout'}
          </Button>

          <Button
            type="button"
            variant="ghost"
            disabled={isPending}
            onClick={onClose}
            className="w-full text-zinc-500 hover:text-zinc-300"
          >
            Keep Going
          </Button>

          <Button
            type="button"
            variant="ghost"
            disabled={isPending}
            onClick={() => {
              dispatch({ type: 'DISCARD' })
              router.push('/client/workouts')
            }}
            className="w-full text-red-700 hover:text-red-500"
          >
            Discard Session
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

// ---------------------------------------------------------------------------
// StatCard helper
// ---------------------------------------------------------------------------

function StatCard({
  icon,
  label,
  value,
}: {
  icon:  React.ReactNode
  label: string
  value: string
}) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 py-3">
      {icon}
      <span className="text-base font-bold text-white">{value}</span>
      <span className="text-[11px] text-zinc-500">{label}</span>
    </div>
  )
}
