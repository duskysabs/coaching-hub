// =============================================================================
// Weekly Check-in Summary Engine
// Pure calculation functions — zero AI, zero async dependencies.
//
// All inputs are plain data arrays that come from the DB.  All outputs are
// plain numbers / strings.  Nothing here touches React, Supabase, or any
// external service.
//
// Public API:
//   generateCheckinSummary(params)   → GeneratedCheckinSummary
// Internal helpers are also exported for unit-testing convenience.
// =============================================================================

import type { DailyMetric, WeeklyCheckin } from '@/types'

// ---------------------------------------------------------------------------
// Result shape
// ---------------------------------------------------------------------------

export interface GeneratedCheckinSummary {
  /** ISO date of the Monday that starts this week */
  week_start_date: string
  /** ISO date of the Sunday that ends this week */
  week_end_date: string

  // ── Volume of data ────────────────────────────────────────────────────────
  /** Number of days in the 7-day window that have at least one metric entry */
  days_with_data: number

  // ── Weight ────────────────────────────────────────────────────────────────
  avg_weight_kg:    number | null
  prev_avg_weight:  number | null
  /** Positive = gained, Negative = lost */
  weight_delta_kg:  number | null

  // ── Body composition ─────────────────────────────────────────────────────
  avg_body_fat_pct: number | null

  // ── Nutrition ─────────────────────────────────────────────────────────────
  avg_calories:     number | null
  prev_avg_calories: number | null
  calories_delta:   number | null

  avg_protein_g:    number | null
  prev_avg_protein: number | null
  protein_delta_g:  number | null

  avg_carbs_g:      number | null
  prev_avg_carbs:   number | null
  carbs_delta_g:    number | null

  avg_fats_g:       number | null
  prev_avg_fats:    number | null
  fats_delta_g:     number | null

  // ── Sleep & Wellbeing ─────────────────────────────────────────────────────
  avg_sleep_hours:   number | null
  avg_sleep_quality: number | null
  avg_mood:          number | null
  avg_steps:         number | null

  // ── Activity ──────────────────────────────────────────────────────────────
  total_workouts: number

  // ── Compliance scores (0–100) ─────────────────────────────────────────────
  /** % of 7 days where at least one metric was logged */
  logging_compliance_pct: number
  /** % of 7 days where a workout was completed */
  workout_compliance_pct: number
  /** Weighted blend: logging 40 % + workout 60 % */
  overall_compliance_pct: number
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export interface CheckinSummaryInput {
  /** Monday of the week being summarised (ISO date) */
  week_start_date:    string
  /** DailyMetric rows for this week — may contain fewer than 7 entries */
  currentWeekMetrics: DailyMetric[]
  /** DailyMetric rows for the PREVIOUS week — used for delta calculations */
  prevWeekMetrics:    DailyMetric[]
  /** Count of workout_sessions with completed_at in this week */
  workoutCount:       number
}

// ---------------------------------------------------------------------------
// Primitive helpers
// ---------------------------------------------------------------------------

/** Arithmetic mean, ignoring null values. Returns null if no non-null input. */
export function mean(values: (number | null | undefined)[]): number | null {
  const valid = values.filter((v): v is number => v != null && isFinite(v))
  if (valid.length === 0) return null
  const sum = valid.reduce((a, b) => a + b, 0)
  return Math.round((sum / valid.length) * 100) / 100
}

/** Signed difference current − previous. Null if either is null. */
export function delta(
  current:  number | null,
  previous: number | null,
): number | null {
  if (current === null || previous === null) return null
  return Math.round((current - previous) * 100) / 100
}

/** Rounds to a given number of decimal places. */
export function round(value: number | null, dp: number = 1): number | null {
  if (value === null) return null
  const factor = Math.pow(10, dp)
  return Math.round(value * factor) / factor
}

// ---------------------------------------------------------------------------
// Compliance helpers
// ---------------------------------------------------------------------------

/**
 * Calculates "logging compliance" — the share of the 7-day window where
 * at least one trackable metric (weight, calories, sleep, or steps) was
 * submitted.
 *
 * Returns a value in [0, 100].
 */
export function computeLoggingCompliance(metrics: DailyMetric[]): number {
  const tracked = metrics.filter(m =>
    m.weight_kg    != null ||
    m.calories_consumed != null ||
    m.sleep_hours  != null ||
    m.steps        != null,
  )
  return Math.round((tracked.length / 7) * 100)
}

/**
 * Calculates "workout compliance" as (workouts completed / 7 days) × 100.
 * Capped at 100 so that a 2-a-day training week doesn't exceed 100%.
 */
export function computeWorkoutCompliance(workoutCount: number): number {
  return Math.min(100, Math.round((workoutCount / 7) * 100))
}

/**
 * Weighted compliance blend.
 *   workout = 60 % (primary goal for most clients)
 *   logging  = 40 % (data quality driver)
 */
export function computeOverallCompliance(
  loggingPct: number,
  workoutPct: number,
): number {
  return Math.round(loggingPct * 0.4 + workoutPct * 0.6)
}

// ---------------------------------------------------------------------------
// Macro summary
// ---------------------------------------------------------------------------

interface MacroAvgs {
  avg_protein_g: number | null
  avg_carbs_g:   number | null
  avg_fats_g:    number | null
  avg_calories:  number | null
}

/** Compute average macros across a set of DailyMetric rows. */
export function computeMacroAverages(metrics: DailyMetric[]): MacroAvgs {
  return {
    avg_protein_g: mean(metrics.map(m => m.protein_g)),
    avg_carbs_g:   mean(metrics.map(m => m.carbs_g)),
    avg_fats_g:    mean(metrics.map(m => m.fats_g)),
    avg_calories:  mean(metrics.map(m => m.calories_consumed)),
  }
}

// ---------------------------------------------------------------------------
// Week boundary helpers
// ---------------------------------------------------------------------------

/**
 * Given a Monday ISO date string, returns the corresponding Sunday.
 * e.g. "2026-06-01" (Mon) → "2026-06-07" (Sun)
 */
export function weekEndDate(weekStart: string): string {
  const d = new Date(`${weekStart}T12:00:00Z`)
  d.setDate(d.getDate() + 6)
  return d.toISOString().split('T')[0]
}

/**
 * Returns the ISO date of the Monday that was 7 days before weekStart.
 */
export function prevWeekStart(weekStart: string): string {
  const d = new Date(`${weekStart}T12:00:00Z`)
  d.setDate(d.getDate() - 7)
  return d.toISOString().split('T')[0]
}

/**
 * Returns the ISO date of the Monday for the week containing `date`.
 * (ISO week: Monday = day 1, Sunday = day 7)
 */
export function currentWeekStart(date: Date = new Date()): string {
  const d = new Date(date)
  const day = d.getUTCDay()        // 0 = Sunday, 1 = Monday, …
  const diff = day === 0 ? -6 : 1 - day  // days back to Monday
  d.setUTCDate(d.getUTCDate() + diff)
  return d.toISOString().split('T')[0]
}

// ---------------------------------------------------------------------------
// Main aggregation function
// ---------------------------------------------------------------------------

/**
 * Aggregates a week's worth of DailyMetric rows into a complete
 * GeneratedCheckinSummary.
 *
 * @example
 * const summary = generateCheckinSummary({
 *   week_start_date:    '2026-06-01',
 *   currentWeekMetrics: metricsThisWeek,
 *   prevWeekMetrics:    metricsPrevWeek,
 *   workoutCount:       3,
 * })
 */
export function generateCheckinSummary(input: CheckinSummaryInput): GeneratedCheckinSummary {
  const { week_start_date, currentWeekMetrics, prevWeekMetrics, workoutCount } = input

  // ── Averages for this week ────────────────────────────────────────────────
  const avg_weight_kg    = mean(currentWeekMetrics.map(m => m.weight_kg))
  const avg_body_fat_pct = mean(currentWeekMetrics.map(m => m.body_fat_pct))
  const avg_sleep_hours  = mean(currentWeekMetrics.map(m => m.sleep_hours))
  const avg_sleep_quality = mean(currentWeekMetrics.map(m => m.sleep_quality))
  const avg_mood         = mean(currentWeekMetrics.map(m => m.mood))
  const avg_steps        = mean(currentWeekMetrics.map(m => m.steps))

  const curr = computeMacroAverages(currentWeekMetrics)
  const prev = computeMacroAverages(prevWeekMetrics)

  // ── Averages for the previous week (for delta) ────────────────────────────
  const prev_avg_weight  = mean(prevWeekMetrics.map(m => m.weight_kg))

  // ── Compliance ────────────────────────────────────────────────────────────
  const logging_compliance_pct  = computeLoggingCompliance(currentWeekMetrics)
  const workout_compliance_pct  = computeWorkoutCompliance(workoutCount)
  const overall_compliance_pct  = computeOverallCompliance(logging_compliance_pct, workout_compliance_pct)

  return {
    week_start_date,
    week_end_date:           weekEndDate(week_start_date),
    days_with_data:          currentWeekMetrics.filter(m =>
      m.weight_kg != null || m.calories_consumed != null ||
      m.sleep_hours != null || m.steps != null,
    ).length,

    // Weight
    avg_weight_kg,
    prev_avg_weight,
    weight_delta_kg:        delta(avg_weight_kg, prev_avg_weight),

    // Body comp
    avg_body_fat_pct,

    // Macros — current
    avg_calories:           curr.avg_calories,
    avg_protein_g:          curr.avg_protein_g,
    avg_carbs_g:            curr.avg_carbs_g,
    avg_fats_g:             curr.avg_fats_g,

    // Macros — previous week
    prev_avg_calories:      prev.avg_calories,
    prev_avg_protein:       prev.avg_protein_g,
    prev_avg_carbs:         prev.avg_carbs_g,
    prev_avg_fats:          prev.avg_fats_g,

    // Macro deltas
    calories_delta:         delta(curr.avg_calories,  prev.avg_calories),
    protein_delta_g:        delta(curr.avg_protein_g, prev.avg_protein_g),
    carbs_delta_g:          delta(curr.avg_carbs_g,   prev.avg_carbs_g),
    fats_delta_g:           delta(curr.avg_fats_g,    prev.avg_fats_g),

    // Sleep & wellbeing
    avg_sleep_hours,
    avg_sleep_quality,
    avg_mood,
    avg_steps,

    // Activity
    total_workouts: workoutCount,

    // Compliance
    logging_compliance_pct,
    workout_compliance_pct,
    overall_compliance_pct,
  }
}

// ---------------------------------------------------------------------------
// Diff formatter — for displaying delta values in the UI
// ---------------------------------------------------------------------------

/**
 * Formats a delta value with sign and optional unit.
 * e.g. formatDelta(-1.2, 'kg') → "−1.2 kg"
 *      formatDelta(200, 'kcal') → "+200 kcal"
 */
export function formatDelta(
  value: number | null,
  unit:  string = '',
  dp:    number = 1,
): string {
  if (value === null) return '—'
  const sign     = value > 0 ? '+' : ''
  const rounded  = Math.abs(value).toFixed(dp)
  const suffix   = unit ? ` ${unit}` : ''
  return `${value < 0 ? '−' : sign}${rounded}${suffix}`
}

/**
 * Returns a Tailwind text-colour class for a compliance percentage.
 *   ≥ 80 → green
 *   ≥ 60 → amber
 *   <  60 → red
 */
export function complianceColour(pct: number): string {
  if (pct >= 80) return 'text-emerald-400'
  if (pct >= 60) return 'text-amber-400'
  return 'text-red-400'
}

/**
 * Converts a GeneratedCheckinSummary into the subset of fields that can
 * be written directly to the weekly_checkins table's auto-populated columns.
 * Use this in the submitWeeklyCheckin server action to pre-fill the row.
 */
export function summaryToCheckinRow(
  s: GeneratedCheckinSummary,
): Partial<{
  avg_weight_kg:            number | null
  avg_calories:             number | null
  avg_steps:                number | null
  avg_sleep_hours:          number | null
  total_workouts_completed: number
}> {
  return {
    avg_weight_kg:            s.avg_weight_kg,
    avg_calories:             s.avg_calories !== null ? Math.round(s.avg_calories) : null,
    avg_steps:                s.avg_steps    !== null ? Math.round(s.avg_steps)    : null,
    avg_sleep_hours:          s.avg_sleep_hours,
    total_workouts_completed: s.total_workouts,
  }
}
