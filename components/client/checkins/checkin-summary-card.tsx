'use client'

// =============================================================================
// CheckinSummaryCard
// Displays the auto-generated weekly summary for a specific Monday week.
// The summary is computed client-side via generateCheckinSummary() — no AI,
// no extra API call.
//
// Usage:
//   <CheckinSummaryCard weekStart="2026-06-01" />
// =============================================================================

import React, { useMemo }     from 'react'
import { useWeekPairMetrics, useWeekWorkoutCount } from '@/hooks/use-progress'
import {
  generateCheckinSummary,
  weekEndDate,
  formatDelta,
  complianceColour,
  type GeneratedCheckinSummary,
} from '@/lib/checkin-summary'
import { cn }                 from '@/lib/utils'
import { Skeleton }           from '@/components/ui/skeleton'
import { Badge }              from '@/components/ui/badge'
import {
  Scale,
  Utensils,
  Moon,
  Dumbbell,
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
}                             from 'lucide-react'

// ---------------------------------------------------------------------------
// Stat row component
// ---------------------------------------------------------------------------

interface StatRowProps {
  icon:   React.ReactNode
  label:  string
  value:  string
  delta?: string | null
  deltaPositive?: boolean   // true = green (e.g. calories up = green for bulking)
  deltaNeutral?:  boolean
  sub?:   string
}

function StatRow({
  icon,
  label,
  value,
  delta,
  deltaPositive = false,
  deltaNeutral = false,
  sub,
}: StatRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-400">
          {icon}
        </div>
        <div>
          <p className="text-sm font-medium text-zinc-200">{value}</p>
          {sub && <p className="text-[11px] text-zinc-600">{sub}</p>}
        </div>
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <span className="text-xs text-zinc-500">{label}</span>
        {delta && delta !== '—' && (
          <span
            className={cn(
              'text-[11px] font-semibold',
              deltaNeutral
                ? 'text-zinc-500'
                : deltaPositive
                  ? 'text-emerald-400'
                  : 'text-red-400',
            )}
          >
            {delta}
          </span>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Compliance ring
// ---------------------------------------------------------------------------

function ComplianceRing({ pct }: { pct: number }) {
  const r              = 28
  const circumference  = 2 * Math.PI * r
  const offset         = circumference * (1 - Math.min(1, pct / 100))
  const colourClass    = complianceColour(pct)

  return (
    <div className="flex flex-col items-center gap-1">
      <svg width="72" height="72" className="-rotate-90">
        <circle
          cx="36" cy="36" r={r}
          fill="none" stroke="#27272a"
          strokeWidth="7"
        />
        <circle
          cx="36" cy="36" r={r}
          fill="none"
          className={cn(
            'transition-all duration-500',
            pct >= 80 ? 'stroke-emerald-500' : pct >= 60 ? 'stroke-amber-500' : 'stroke-red-500',
          )}
          strokeWidth="7"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className={cn('text-sm font-bold', colourClass)}>{pct}%</span>
      <span className="text-[10px] text-zinc-600">Compliance</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Loaded card
// ---------------------------------------------------------------------------

function SummaryContent({ s, weekStart }: { s: GeneratedCheckinSummary; weekStart: string }) {
  const DeltaIcon = ({ delta }: { delta: number | null }) => {
    if (!delta)          return <Minus   className="h-3 w-3" />
    if (delta > 0)       return <TrendingUp   className="h-3 w-3" />
    return               <TrendingDown   className="h-3 w-3" />
  }

  return (
    <div className="flex flex-col gap-0">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <div>
          <p className="text-sm font-semibold text-zinc-100">
            Week of {new Date(`${weekStart}T12:00:00Z`).toLocaleDateString('en-US', {
              month: 'long', day: 'numeric', year: 'numeric',
            })}
          </p>
          <p className="text-xs text-zinc-500">
            {s.days_with_data} / 7 days logged
          </p>
        </div>
        <ComplianceRing pct={s.overall_compliance_pct} />
      </div>

      {/* ── Stats list ──────────────────────────────────────────────── */}
      <div className="divide-y divide-zinc-800/60">
        {/* Weight */}
        {s.avg_weight_kg !== null && (
          <StatRow
            icon={<Scale className="h-4 w-4" />}
            label="Avg weight"
            value={`${s.avg_weight_kg} kg`}
            delta={formatDelta(s.weight_delta_kg, 'kg')}
            deltaPositive={false}  // weight loss is green for most clients
            deltaNeutral={s.weight_delta_kg === null || s.weight_delta_kg === 0}
            sub={s.prev_avg_weight ? `Prev: ${s.prev_avg_weight} kg` : undefined}
          />
        )}

        {/* Calories */}
        {s.avg_calories !== null && (
          <StatRow
            icon={<Utensils className="h-4 w-4" />}
            label="Avg calories"
            value={`${Math.round(s.avg_calories).toLocaleString()} kcal`}
            delta={s.calories_delta ? formatDelta(s.calories_delta, 'kcal', 0) : null}
            deltaNeutral
          />
        )}

        {/* Macros */}
        {(s.avg_protein_g || s.avg_carbs_g || s.avg_fats_g) && (
          <StatRow
            icon={<Activity className="h-4 w-4" />}
            label="Avg macros"
            value={[
              s.avg_protein_g != null ? `P ${Math.round(s.avg_protein_g)}g` : null,
              s.avg_carbs_g   != null ? `C ${Math.round(s.avg_carbs_g)}g`   : null,
              s.avg_fats_g    != null ? `F ${Math.round(s.avg_fats_g)}g`    : null,
            ].filter(Boolean).join(' · ')}
            delta={s.protein_delta_g ? formatDelta(s.protein_delta_g, 'g protein') : null}
            deltaNeutral
          />
        )}

        {/* Sleep */}
        {s.avg_sleep_hours !== null && (
          <StatRow
            icon={<Moon className="h-4 w-4" />}
            label="Avg sleep"
            value={`${s.avg_sleep_hours} h`}
            delta={null}
            sub={s.avg_sleep_quality != null ? `Quality: ${s.avg_sleep_quality}/10` : undefined}
          />
        )}

        {/* Workouts */}
        <StatRow
          icon={<Dumbbell className="h-4 w-4" />}
          label="Workouts"
          value={`${s.total_workouts} session${s.total_workouts !== 1 ? 's' : ''}`}
          delta={null}
          sub={`${s.workout_compliance_pct}% of 7 days`}
        />
      </div>

      {/* ── Compliance breakdown ─────────────────────────────────────── */}
      <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
        <div className="flex flex-col items-center">
          <span className={cn('text-base font-bold', complianceColour(s.logging_compliance_pct))}>
            {s.logging_compliance_pct}%
          </span>
          <span className="text-[10px] text-zinc-600">Data logging</span>
        </div>
        <div className="flex flex-col items-center">
          <span className={cn('text-base font-bold', complianceColour(s.workout_compliance_pct))}>
            {s.workout_compliance_pct}%
          </span>
          <span className="text-[10px] text-zinc-600">Training</span>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Public component
// ---------------------------------------------------------------------------

interface CheckinSummaryCardProps {
  weekStart:  string   // YYYY-MM-DD (must be a Monday)
  className?: string
}

export function CheckinSummaryCard({ weekStart, className }: CheckinSummaryCardProps) {
  const weekEnd = weekEndDate(weekStart)

  const { data: metrics, isLoading: metricsLoading } = useWeekPairMetrics(weekStart)
  const { data: workoutCount = 0, isLoading: workoutsLoading } =
    useWeekWorkoutCount(weekStart, weekEnd)

  const isLoading = metricsLoading || workoutsLoading

  const summary = useMemo<GeneratedCheckinSummary | null>(() => {
    if (!metrics) return null
    return generateCheckinSummary({
      week_start_date:    weekStart,
      currentWeekMetrics: metrics.currentWeekMetrics,
      prevWeekMetrics:    metrics.prevWeekMetrics,
      workoutCount:       workoutCount ?? 0,
    })
  }, [metrics, workoutCount, weekStart])

  return (
    <div
      className={cn(
        'rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4',
        className,
      )}
    >
      {isLoading ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-40 bg-zinc-800" />
            <Skeleton className="h-16 w-16 rounded-full bg-zinc-800" />
          </div>
          {[1, 2, 3, 4].map(i => (
            <Skeleton key={i} className="h-10 w-full bg-zinc-800" />
          ))}
        </div>
      ) : summary ? (
        <SummaryContent s={summary} weekStart={weekStart} />
      ) : (
        <p className="py-8 text-center text-sm text-zinc-600">
          No data available for this week.
        </p>
      )}
    </div>
  )
}
