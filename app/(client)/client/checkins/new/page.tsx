'use client'

// =============================================================================
// Weekly Check-In Submission  —  /client/checkins/new
// Multi-step guided review form.
//   Step 1: Adherence sliders (nutrition + training)
//   Step 2: Wellbeing sliders (energy, stress, sleep quality)
//   Step 3: Reflection text fields (wins, challenges, questions)
//   Step 4: Auto-generated summary + submit
//
// Bound to submitCheckinSchema via React Hook Form + Zod.
// Week stats (avg weight, calories, sleep, workout %) calculated from
// last 7 days of daily_metrics via TanStack Query.
// =============================================================================

import React, { useState, useMemo } from 'react'
import { useForm, Controller }  from 'react-hook-form'
import { zodResolver }          from '@hookform/resolvers/zod'
import { useRouter }            from 'next/navigation'
import { toast }                from 'sonner'
import {
  ChevronRight, ChevronLeft, Check, ClipboardCheck,
  TrendingUp, TrendingDown, Minus,
  Loader2, AlertCircle, Flame, Scale, Moon, Activity,
} from 'lucide-react'
import { Slider }   from '@/components/ui/slider'
import { Skeleton } from '@/components/ui/skeleton'
import { cn }       from '@/lib/utils'
import { submitCheckinSchema, type SubmitCheckinFormValues } from '@/schemas/checkin.schema'
import { useAllDailyMetrics } from '@/hooks/use-progress'
import { subDays, format }    from 'date-fns'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isoLocal(d: Date): string {
  const y  = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  return `${y}-${mo}-${da}`
}

/** Sunday that opens the current local-calendar week (week_start_date). */
function sundayOfWeek(): string {
  const d = new Date()
  d.setDate(d.getDate() - d.getDay())  // back to Sunday (day 0)
  return isoLocal(d)
}

/** Saturday that closes the current local-calendar week. */
function saturdayOfWeek(): string {
  const d = new Date()
  const day = d.getDay()  // 0 = Sun … 6 = Sat
  d.setDate(d.getDate() + (day === 6 ? 0 : 6 - day))
  return isoLocal(d)
}

function isoToday(): string {
  return isoLocal(new Date())
}

function formatWeek(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  })
}

function avg(arr: (number | null | undefined)[]): number | null {
  const v = arr.filter((x): x is number => x != null)
  return v.length === 0 ? null : v.reduce((a, b) => a + b, 0) / v.length
}

// ---------------------------------------------------------------------------
// Step components
// ---------------------------------------------------------------------------

const TOTAL_STEPS = 4

function StepIndicator({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-2">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'h-1.5 flex-1 rounded-full transition-all duration-300',
            i <  current ? 'bg-indigo-600'    :
            i === current ? 'bg-indigo-400'   :
                            'bg-zinc-800',
          )}
        />
      ))}
    </div>
  )
}

function SliderQuestion({
  label, description, value, onChange,
  low = 'Low', high = 'High',
}: {
  label:        string
  description?: string
  value:        number | null | undefined
  onChange:     (v: number) => void
  low?:         string
  high?:        string
}) {
  const display = value ?? 5
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
      <div className="mb-1 flex items-center justify-between">
        <p className="text-sm font-semibold text-zinc-200">{label}</p>
        <span className="text-2xl font-bold tabular-nums text-indigo-400">{display}</span>
      </div>
      {description && <p className="mb-4 text-xs text-zinc-600">{description}</p>}
      <Slider
        min={1} max={10} step={1}
        value={[display]}
        onValueChange={([v]) => onChange(v)}
        className="w-full"
      />
      <div className="mt-2 flex justify-between text-[10px] text-zinc-700">
        <span>1 — {low}</span>
        <span>{high} — 10</span>
      </div>
    </div>
  )
}

function TextQuestion({
  label, description, placeholder, rows = 4,
  value, onChange, error,
}: {
  label:        string
  description?: string
  placeholder:  string
  rows?:        number
  value:        string
  onChange:     (v: string) => void
  error?:       string
}) {
  return (
    <div>
      <p className="mb-1 text-sm font-semibold text-zinc-200">{label}</p>
      {description && <p className="mb-2 text-xs text-zinc-600">{description}</p>}
      <textarea
        rows={rows}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          'block w-full resize-none rounded-xl border bg-zinc-900/60 px-4 py-3',
          'text-sm text-zinc-100 placeholder:text-zinc-700',
          'outline-none transition-colors focus:border-indigo-500',
          error ? 'border-red-500/70' : 'border-zinc-800 hover:border-zinc-700',
        )}
      />
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Week summary (auto-calculated from daily_metrics)
// ---------------------------------------------------------------------------

function WeekSummaryBox() {
  const { data: metrics = [], isLoading } = useAllDailyMetrics()

  // The week spans Sunday (weekStart) → Saturday (weekEnd).
  // We show whatever has been logged up to today so the preview is live.
  const weekStart = sundayOfWeek()
  const weekEnd   = saturdayOfWeek()  // Saturday caps the range even mid-week

  const weekMetrics = useMemo(
    () => metrics.filter(m => m.date >= weekStart && m.date <= weekEnd),
    [metrics, weekStart, weekEnd],
  )

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-10 w-full rounded-xl bg-zinc-800" />
        ))}
      </div>
    )
  }

  const avgWeight   = avg(weekMetrics.map(m => m.weight_kg))
  const avgCalories = avg(weekMetrics.map(m => m.calories_consumed))
  const avgSleep    = avg(weekMetrics.map(m => m.sleep_hours))
  const daysLogged  = weekMetrics.length

  // Weight change from first to last entry this week
  const weightEntries = weekMetrics.filter(m => m.weight_kg != null).map(m => m.weight_kg!)
  const weightChange  = weightEntries.length >= 2
    ? weightEntries[weightEntries.length - 1] - weightEntries[0]
    : null

  const stats = [
    { icon: Scale,    label: 'Avg Weight',    value: avgWeight   != null ? `${avgWeight.toFixed(1)} kg`   : 'N/A', sub: weightChange != null ? `${weightChange > 0 ? '+' : ''}${weightChange.toFixed(1)}kg` : '' },
    { icon: Flame,    label: 'Avg Calories',  value: avgCalories != null ? `${Math.round(avgCalories)} kcal` : 'N/A', sub: '' },
    { icon: Moon,     label: 'Avg Sleep',     value: avgSleep    != null ? `${avgSleep.toFixed(1)} hrs`   : 'N/A', sub: '' },
    { icon: Activity, label: 'Days Logged',   value: `${daysLogged} / 7`, sub: `${Math.round((daysLogged / 7) * 100)}% completion` },
  ]

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-600">
        Week of {formatWeek(weekStart)} — Auto-Generated Summary
      </p>
      <div className="grid grid-cols-2 gap-2">
        {stats.map(({ icon: Icon, label, value, sub }) => (
          <div key={label} className="rounded-xl bg-zinc-950/60 px-3 py-2.5">
            <div className="mb-0.5 flex items-center gap-1.5">
              <Icon className="h-3.5 w-3.5 text-zinc-600" />
              <span className="text-[10px] text-zinc-600">{label}</span>
            </div>
            <p className="text-base font-bold text-zinc-200">{value}</p>
            {sub && (
              <p className={cn(
                'text-[10px]',
                sub.includes('+') ? 'text-rose-500' : sub.startsWith('-') ? 'text-emerald-500' : 'text-zinc-600',
              )}>{sub}</p>
            )}
          </div>
        ))}
      </div>

      {weekMetrics.length === 0 && (
        <p className="mt-3 text-center text-xs text-zinc-700">
          No daily metrics logged this week — data will appear after you log your first entry.
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function NewCheckinPage() {
  const router     = useRouter()
  const weekStart  = sundayOfWeek()
  const [step, setStep] = useState(0)   // 0-indexed
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    control,
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<SubmitCheckinFormValues>({
    resolver:      zodResolver(submitCheckinSchema),
    defaultValues: {
      week_start_date:     weekStart,
      adherence_nutrition: 7,
      adherence_training:  7,
      energy_level:        5,
      stress_level:        5,
      sleep_quality:       6,
      wins:                '',
      struggles:           '',
      questions:           '',
    },
  })

  // Saturday-only gate — rendered AFTER all hooks
  const dayNum = new Date().getDay() // 0 = Sunday, 6 = Saturday
  if (dayNum !== 6) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-center">
        <div className="max-w-sm space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-8">
          <ClipboardCheck className="mx-auto h-10 w-10 text-zinc-600" />
          <h1 className="text-lg font-bold text-zinc-100">Weekly Check-In</h1>
          <p className="text-sm text-zinc-500">
            Check-ins open on <span className="font-semibold text-zinc-300">Saturdays</span>.
            Come back then to submit your weekly review.
          </p>
          <button
            onClick={() => router.replace('/client/checkins')}
            className="w-full rounded-xl border border-zinc-700 py-3 text-sm font-medium text-zinc-400 hover:bg-zinc-800"
          >
            Back to Check-ins
          </button>
        </div>
      </main>
    )
  }

  async function onSubmit(values: SubmitCheckinFormValues) {
    setSubmitting(true)
    setServerError(null)
    try {
      const { submitWeeklyCheckin } = await import('@/actions/metrics.actions')
      const result = await submitWeeklyCheckin(values)
      if (result.error) {
        setServerError(result.error)
        setSubmitting(false)
        return
      }
      toast.success('Check-in submitted!', {
        description: `Week of ${formatWeek(weekStart)} — your coach will review it soon.`,
      })
      router.replace('/client/checkins')
    } catch {
      setServerError('Network error — please try again.')
      setSubmitting(false)
    }
  }

  function next() { setStep(s => Math.min(s + 1, TOTAL_STEPS - 1)) }
  function prev() {
    if (step === 0) { router.replace('/client/checkins'); return }
    setStep(s => Math.max(s - 1, 0))
  }

  const stepTitles = ['Adherence', 'Wellbeing', 'Reflection', 'Review & Submit']

  return (
    <main className="min-h-screen bg-zinc-950 pb-12">
      <div className="mx-auto max-w-lg px-4 pt-8">

        {/* ── Header ────────────────────────────────────────────── */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-1">
            <ClipboardCheck className="h-5 w-5 text-indigo-400" />
            <h1 className="text-xl font-bold text-zinc-100">Weekly Check-In</h1>
          </div>
          <p className="text-sm text-zinc-500">Week of {formatWeek(weekStart)}</p>
        </div>

        {/* ── Step indicator ────────────────────────────────────── */}
        <div className="mb-1">
          <StepIndicator current={step} total={TOTAL_STEPS} />
        </div>
        <p className="mb-6 text-right text-xs text-zinc-600">
          Step {step + 1} of {TOTAL_STEPS} — {stepTitles[step]}
        </p>

        {/* ── Server error ──────────────────────────────────────── */}
        {serverError && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-800/50 bg-red-950/30 px-4 py-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <p className="text-sm text-red-300">{serverError}</p>
          </div>
        )}

        {/* ── Step content ──────────────────────────────────────── */}
        <form onSubmit={handleSubmit(onSubmit)} noValidate>

          {/* Step 0: Adherence */}
          {step === 0 && (
            <div className="space-y-4">
              <Controller
                name="adherence_nutrition"
                control={control}
                render={({ field }) => (
                  <SliderQuestion
                    label="Nutrition Adherence"
                    description="How closely did you follow your nutrition targets this week?"
                    value={field.value as number}
                    onChange={field.onChange}
                    low="Off plan"
                    high="On point"
                  />
                )}
              />
              <Controller
                name="adherence_training"
                control={control}
                render={({ field }) => (
                  <SliderQuestion
                    label="Training Adherence"
                    description="How consistently did you follow your training program?"
                    value={field.value as number}
                    onChange={field.onChange}
                    low="Missed a lot"
                    high="Never missed"
                  />
                )}
              />
            </div>
          )}

          {/* Step 1: Wellbeing */}
          {step === 1 && (
            <div className="space-y-4">
              <Controller
                name="energy_level"
                control={control}
                render={({ field }) => (
                  <SliderQuestion
                    label="Average Energy Level"
                    description="How was your general energy throughout the week?"
                    value={field.value as number}
                    onChange={field.onChange}
                    low="Exhausted"
                    high="Energised"
                  />
                )}
              />
              <Controller
                name="stress_level"
                control={control}
                render={({ field }) => (
                  <SliderQuestion
                    label="Stress Level"
                    description="How stressed did you feel overall this week? (Higher = more stressed)"
                    value={field.value as number}
                    onChange={field.onChange}
                    low="Relaxed"
                    high="Very stressed"
                  />
                )}
              />
              <Controller
                name="sleep_quality"
                control={control}
                render={({ field }) => (
                  <SliderQuestion
                    label="Sleep Quality"
                    description="How well did you sleep this week?"
                    value={field.value as number}
                    onChange={field.onChange}
                    low="Poor"
                    high="Excellent"
                  />
                )}
              />
            </div>
          )}

          {/* Step 2: Reflection */}
          {step === 2 && (
            <div className="space-y-5">
              <Controller
                name="wins"
                control={control}
                render={({ field }) => (
                  <TextQuestion
                    label="What went well? 🏆"
                    description="Celebrate your wins — workouts completed, nutrition goals hit, lifestyle habits."
                    placeholder="This week I nailed my training sessions and hit my protein targets every day…"
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    error={errors.wins?.message}
                  />
                )}
              />
              <Controller
                name="struggles"
                control={control}
                render={({ field }) => (
                  <TextQuestion
                    label="What was challenging? 🧱"
                    description="Be honest — challenges help your coach personalise your plan."
                    placeholder="Work stress made it hard to eat well mid-week. Missed my Friday workout…"
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    error={errors.struggles?.message}
                  />
                )}
              />
              <Controller
                name="questions"
                control={control}
                render={({ field }) => (
                  <TextQuestion
                    label="Questions for your coach 💬"
                    description="Anything you want answered or adjusted going into next week?"
                    placeholder="Should I increase my calories now that I've hit my weight target?"
                    rows={3}
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    error={errors.questions?.message}
                  />
                )}
              />
            </div>
          )}

          {/* Step 3: Summary + Submit */}
          {step === 3 && (
            <div className="space-y-5">
              <p className="text-sm text-zinc-500">
                Review your auto-generated week summary below, then submit your check-in for coach review.
              </p>

              <WeekSummaryBox />

              {/* Recap of slider answers */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-600">Your Ratings</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {[
                    { label: 'Nutrition adherence', value: watch('adherence_nutrition') },
                    { label: 'Training adherence',  value: watch('adherence_training')  },
                    { label: 'Energy level',        value: watch('energy_level')        },
                    { label: 'Stress level',        value: watch('stress_level')        },
                    { label: 'Sleep quality',       value: watch('sleep_quality')       },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between">
                      <span className="text-zinc-600">{label}</span>
                      <span className="font-bold text-indigo-400">{value ?? '—'}/10</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={submitting}
                className={cn(
                  'flex w-full items-center justify-center gap-2 rounded-2xl py-4',
                  'bg-indigo-600 text-sm font-semibold text-white',
                  'transition-colors hover:bg-indigo-500 active:bg-indigo-700',
                  'disabled:cursor-not-allowed disabled:opacity-60',
                )}
              >
                {submitting ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> Submitting…</>
                ) : (
                  <><Check className="h-4 w-4" /> Submit Check-In</>
                )}
              </button>
            </div>
          )}

          {/* ── Navigation buttons ─────────────────────────────── */}
          <div className="mt-6 flex gap-3 justify-between">
            {
              <button
                type="button"
                onClick={prev}
                className="flex items-center gap-1.5 rounded-xl border border-zinc-700 px-5 py-3 text-sm font-medium text-zinc-400 transition-colors hover:bg-zinc-800"
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </button>
            }
            {step < TOTAL_STEPS - 1 && (
              <button
                type="button"
                onClick={next}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-500"
              >
                Next <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>

        </form>
      </div>
    </main>
  )
}
