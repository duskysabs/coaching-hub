'use client'

// =============================================================================
// Daily Metrics Entry  —  /client/metrics
// Single-scroll form for quick daily data entry.
// Sliders for subjective metrics (stress, energy, hunger, mood).
// Numeric inputs for weight and macronutrients.
// React Hook Form + Zod via upsertDailyMetricSchema.
// Enforces single-entry-per-day via upsert (onConflict: client_id, date).
// =============================================================================

import { useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver }         from '@hookform/resolvers/zod'
import { toast }               from 'sonner'
import { useRouter }           from 'next/navigation'
import {
  Scale, Flame, Beef, Wheat, Moon, Zap,
  Activity, Loader2, Check, AlertCircle, CalendarDays,
} from 'lucide-react'
import { Slider }   from '@/components/ui/slider'
import { Skeleton } from '@/components/ui/skeleton'
import { cn }       from '@/lib/utils'
import { upsertDailyMetricSchema, type UpsertDailyMetricFormValues } from '@/schemas/metrics.schema'
import { useDailyMetric, useUpsertDailyMetric }                       from '@/hooks/use-daily-metrics'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isoToday(): string {
  // Use local calendar date so clients in any timezone see today, not UTC.
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatDateFull(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  })
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-600">
      {children}
    </p>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="mt-1 text-xs text-red-400">{message}</p>
}

function NumericField({
  label, icon: Icon, name, unit, step = '0.1', min = '0', placeholder,
  register, error,
}: {
  label:       string
  icon:        React.FC<{ className?: string }>
  name:        string
  unit:        string
  step?:       string
  min?:        string
  placeholder: string
  register:    ReturnType<typeof useForm>['register']
  error?:      string
}) {
  return (
    <div>
      <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-zinc-300">
        <Icon className="h-3.5 w-3.5 text-zinc-500" />
        {label}
        <span className="ml-auto text-[10px] text-zinc-600">{unit}</span>
      </label>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        placeholder={placeholder}
        aria-invalid={!!error}
        {...(register as (name: string) => object)(name)}
        className={cn(
          'block w-full rounded-xl border bg-zinc-900/60 px-4 py-3',
          'text-base text-zinc-100 placeholder:text-zinc-700',
          'outline-none transition-colors',
          'focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20',
          error ? 'border-red-500/70' : 'border-zinc-800 hover:border-zinc-700',
        )}
      />
      <FieldError message={error} />
    </div>
  )
}

function SliderField({
  label, icon: Icon, accent,
  value, onChange, min = 1, max = 10,
}: {
  label:    string
  icon:     React.FC<{ className?: string }>
  accent:   string
  value:    number | null | undefined
  onChange: (v: number) => void
  min?:     number
  max?:     number
}) {
  const display = value ?? min

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm font-medium text-zinc-300">
          <Icon className={cn('h-4 w-4', accent)} />
          {label}
        </label>
        <span className={cn('text-2xl font-bold tabular-nums', accent)}>{display}</span>
      </div>
      <Slider
        min={min}
        max={max}
        step={1}
        value={[display]}
        onValueChange={([v]) => onChange(v)}
        className="w-full"
      />
      <div className="mt-1.5 flex justify-between text-[10px] text-zinc-700">
        <span>{min} — Low</span>
        <span>High — {max}</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function MetricsPage() {
  const router = useRouter()
  const today  = isoToday()

  const { data: existing, isLoading, error: loadError } = useDailyMetric(today)
  const upsertMutation = useUpsertDailyMetric()

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<UpsertDailyMetricFormValues>({
    resolver:      zodResolver(upsertDailyMetricSchema),
    defaultValues: {
      date:              today,
      weight_kg:         '',
      calories_consumed: '',
      protein_g:         '',
      carbs_g:           '',
      fats_g:            '',
      steps:             '',
      sleep_hours:       '',
      sleep_quality:     5,
      mood:              5,
      notes:             '',
    } as unknown as UpsertDailyMetricFormValues,
  })

  // Pre-fill form with existing data for today
  useEffect(() => {
    if (!existing) return
    reset({
      date:              today,
      weight_kg:         existing.weight_kg         != null ? String(existing.weight_kg)         : '',
      calories_consumed: existing.calories_consumed != null ? String(existing.calories_consumed) : '',
      protein_g:         existing.protein_g         != null ? String(existing.protein_g)         : '',
      carbs_g:           existing.carbs_g           != null ? String(existing.carbs_g)           : '',
      fats_g:            existing.fats_g            != null ? String(existing.fats_g)            : '',
      steps:             existing.steps             != null ? String(existing.steps)             : '',
      sleep_hours:       existing.sleep_hours       != null ? String(existing.sleep_hours)       : '',
      sleep_quality:     existing.sleep_quality     ?? 5,
      mood:              existing.mood              ?? 5,
      notes:             existing.notes             ?? '',
    } as unknown as UpsertDailyMetricFormValues)
  }, [existing, today, reset])

  async function onSubmit(values: UpsertDailyMetricFormValues) {
    try {
      await upsertMutation.mutateAsync(values)
      toast.success('Metrics saved', { description: formatDateFull(today) })
      router.push('/client/dashboard')
    } catch (err) {
      toast.error('Could not save metrics', {
        description: err instanceof Error ? err.message : 'Please try again.',
      })
    }
  }

  // ── Loading state ──────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <main className="min-h-screen bg-zinc-950 px-4 py-8">
        <div className="mx-auto max-w-lg space-y-4">
          <Skeleton className="h-8 w-48 rounded-xl bg-zinc-800" />
          <Skeleton className="h-4 w-64 rounded-lg bg-zinc-800" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl bg-zinc-800" />
          ))}
        </div>
      </main>
    )
  }

  // ── Error state ────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-4">
        <div className="flex max-w-sm flex-col items-center gap-4 rounded-2xl border border-red-900/50 bg-red-950/20 p-8 text-center">
          <AlertCircle className="h-10 w-10 text-red-400" />
          <p className="text-base font-medium text-red-300">Failed to load today's metrics</p>
          <p className="text-sm text-red-600">{loadError.message}</p>
          <button
            onClick={() => router.refresh()}
            className="rounded-xl bg-red-800/40 px-4 py-2 text-sm text-red-300 hover:bg-red-800/60"
          >
            Retry
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-950 pb-10">
      <div className="mx-auto max-w-lg px-4 pt-8">

        {/* ── Page header ─────────────────────────────────────────────── */}
        <div className="mb-7">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-indigo-400" />
            <h1 className="text-xl font-bold tracking-tight text-zinc-100">Daily Metrics</h1>
          </div>
          <p className="mt-1 text-sm text-zinc-500">{formatDateFull(today)}</p>
          {existing && (
            <p className="mt-1 flex items-center gap-1 text-xs text-emerald-500">
              <Check className="h-3 w-3" /> Previously saved today — editing
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">

          {/* ── Body Composition ──────────────────────────────────────── */}
          <section>
            <SectionHeading>Body Composition</SectionHeading>
            <NumericField
              label="Weight" icon={Scale} name="weight_kg" unit="kg"
              step="0.1" min="20" placeholder="75.0"
              register={register} error={typeof errors.weight_kg?.message === 'string' ? errors.weight_kg.message : undefined}
            />
          </section>

          {/* ── Nutrition ─────────────────────────────────────────────── */}
          <section>
            <SectionHeading>Nutrition</SectionHeading>
            <div className="space-y-3">
              <NumericField
                label="Calories"      icon={Flame}    name="calories_consumed" unit="kcal"
                step="1" placeholder="2200"
                register={register} error={typeof errors.calories_consumed?.message === 'string' ? errors.calories_consumed.message : undefined}
              />
              <div className="grid grid-cols-3 gap-3">
                <NumericField
                  label="Protein" icon={Beef}    name="protein_g" unit="g"
                  step="1" placeholder="180"
                  register={register} error={typeof errors.protein_g?.message === 'string' ? errors.protein_g.message : undefined}
                />
                <NumericField
                  label="Carbs"   icon={Wheat}   name="carbs_g"   unit="g"
                  step="1" placeholder="250"
                  register={register} error={typeof errors.carbs_g?.message === 'string' ? errors.carbs_g.message : undefined}
                />
                <NumericField
                  label="Fats"    icon={Activity} name="fats_g"   unit="g"
                  step="1" placeholder="70"
                  register={register} error={typeof errors.fats_g?.message === 'string' ? errors.fats_g.message : undefined}
                />
              </div>
            </div>
          </section>

          {/* ── Activity ──────────────────────────────────────────────── */}
          <section>
            <SectionHeading>Activity & Sleep</SectionHeading>
            <div className="grid grid-cols-2 gap-3">
              <NumericField
                label="Steps"       icon={Activity} name="steps"       unit="steps"
                step="100" placeholder="8000"
                register={register} error={typeof errors.steps?.message === 'string' ? errors.steps.message : undefined}
              />
              <NumericField
                label="Sleep Hours" icon={Moon}     name="sleep_hours" unit="hrs"
                step="0.5" placeholder="7.5"
                register={register} error={typeof errors.sleep_hours?.message === 'string' ? errors.sleep_hours.message : undefined}
              />
            </div>
          </section>

          {/* ── Subjective sliders ────────────────────────────────────── */}
          <section>
            <SectionHeading>How Did You Feel?</SectionHeading>
            <div className="space-y-3">
              <Controller
                name="sleep_quality"
                control={control}
                render={({ field }) => (
                  <SliderField
                    label="Sleep Quality"  icon={Moon}     accent="text-indigo-400"
                    value={field.value as number} onChange={field.onChange}
                  />
                )}
              />
              <Controller
                name="mood"
                control={control}
                render={({ field }) => (
                  <SliderField
                    label="Overall Mood"   icon={Zap}      accent="text-amber-400"
                    value={field.value as number} onChange={field.onChange}
                  />
                )}
              />
            </div>
          </section>

          {/* ── Notes ─────────────────────────────────────────────────── */}
          <section>
            <SectionHeading>Notes</SectionHeading>
            <textarea
              placeholder="Any observations about today…"
              rows={3}
              {...register('notes')}
              className="block w-full resize-none rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-700 outline-none transition-colors focus:border-indigo-500 hover:border-zinc-700"
            />
          </section>

          {/* ── Submit ────────────────────────────────────────────────── */}
          <button
            type="submit"
            disabled={isSubmitting || upsertMutation.isPending}
            className={cn(
              'flex w-full items-center justify-center gap-2 rounded-xl py-4',
              'bg-indigo-600 text-sm font-semibold text-white',
              'transition-colors hover:bg-indigo-500 active:bg-indigo-700',
              'disabled:cursor-not-allowed disabled:opacity-60',
            )}
          >
            {(isSubmitting || upsertMutation.isPending) ? (
              <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
            ) : (
              <><Check className="h-4 w-4" /> Save Today's Metrics</>
            )}
          </button>

        </form>
      </div>
    </main>
  )
}
