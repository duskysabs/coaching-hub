// =============================================================================
// Analytics Engine
// Pure, side-effect-free data transformation functions for Recharts.
// Zero dependencies on React, Supabase, or any async logic.
//
// Usage flow:
//   raw DailyMetric[] → filterMetricsByRange → fillDateGaps → toChart*Data
//   The resulting arrays are safe to pass directly to Recharts data props.
// =============================================================================

import type { DailyMetric } from '@/types'

// ---------------------------------------------------------------------------
// Date range type
// ---------------------------------------------------------------------------

export type DateRange = '7d' | '30d' | '90d' | 'all'

export const DATE_RANGE_LABELS: Record<DateRange, string> = {
  '7d':  '7 Days',
  '30d': '30 Days',
  '90d': '90 Days',
  'all': 'All Time',
}

// ---------------------------------------------------------------------------
// Chart point shapes
// ---------------------------------------------------------------------------

export interface WeightCaloriesPoint {
  date:              string         // YYYY-MM-DD
  dateLabel:         string         // e.g. "Jan 1"
  weight_kg:         number | null
  weight_7d_avg:     number | null  // rolling 7-day average
  calories_consumed: number | null
}

export interface SleepEnergyPoint {
  date:          string
  dateLabel:     string
  sleep_hours:   number | null
  sleep_quality: number | null
  mood:          number | null
}

export interface StepsWaterPoint {
  date:     string
  dateLabel: string
  steps:    number | null
  water_ml: number | null
}

export interface BodyCompPoint {
  date:          string
  dateLabel:     string
  weight_kg:     number | null
  body_fat_pct:  number | null
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** YYYY-MM-DD → human-readable tick label (e.g. "Jun 1") */
export function formatDateLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)  // noon UTC avoids DST boundary issues
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Returns the ISO date string N days before today */
function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().split('T')[0]
}

/**
 * Pads a sorted metric array with null-placeholder entries for every calendar
 * date in [startDate, endDate] that is missing from the data.  This ensures
 * Recharts renders a continuous X-axis with visible gaps instead of
 * collapsing the time axis.
 */
export function fillDateGaps(
  metrics:   DailyMetric[],
  startDate: string,
  endDate:   string,
): DailyMetric[] {
  const byDate = new Map<string, DailyMetric>()
  for (const m of metrics) byDate.set(m.date, m)

  const result: DailyMetric[] = []
  const cursor = new Date(`${startDate}T12:00:00Z`)
  const end    = new Date(`${endDate}T12:00:00Z`)

  while (cursor <= end) {
    const iso = cursor.toISOString().split('T')[0]
    if (byDate.has(iso)) {
      result.push(byDate.get(iso)!)
    } else {
      // Null placeholder — all numeric fields are null, required fields are stubbed
      result.push({
        id:                iso,         // placeholder id
        client_id:         '',
        date:              iso,
        weight_kg:         null,
        body_fat_pct:      null,
        calories_consumed: null,
        protein_g:         null,
        carbs_g:           null,
        fats_g:            null,
        steps:             null,
        sleep_hours:       null,
        sleep_quality:     null,
        water_ml:          null,
        mood:              null,
        notes:             null,
        created_at:        iso,
        updated_at:        iso,
      })
    }
    cursor.setDate(cursor.getDate() + 1)
  }

  return result
}

/**
 * Filters an array of DailyMetric rows by a DateRange bucket relative to
 * today.  The array must already be sorted ascending by date.
 */
export function filterMetricsByRange(
  metrics: DailyMetric[],
  range:   DateRange,
): DailyMetric[] {
  if (range === 'all') return metrics
  const n   = range === '7d' ? 7 : range === '30d' ? 30 : 90
  const cut = daysAgo(n)
  return metrics.filter(m => m.date >= cut)
}

/**
 * Computes a rolling average over an array of nullable numbers.
 * Null values in the input are skipped; a null is emitted if the window
 * contains no non-null values.
 *
 * @param values  Input series (same length as the returned array)
 * @param window  Rolling window size (default 7)
 */
export function rollingAverage(
  values: (number | null)[],
  window: number = 7,
): (number | null)[] {
  return values.map((_, i) => {
    const slice  = values.slice(Math.max(0, i - window + 1), i + 1)
    const nonNull = slice.filter((v): v is number => v !== null)
    return nonNull.length > 0
      ? Math.round((nonNull.reduce((a, b) => a + b, 0) / nonNull.length) * 10) / 10
      : null
  })
}

/**
 * Computes a simple linear regression trend line over nullable values.
 * Returns the fitted y-value for each x position, or null if fewer than
 * 2 data points exist.
 *
 * Useful for showing the overall weight direction independent of noise.
 */
export function linearTrend(values: (number | null)[]): (number | null)[] {
  const points: { x: number; y: number }[] = []
  values.forEach((v, i) => { if (v !== null) points.push({ x: i, y: v }) })

  if (points.length < 2) return values.map(() => null)

  const n    = points.length
  const sumX = points.reduce((s, p) => s + p.x, 0)
  const sumY = points.reduce((s, p) => s + p.y, 0)
  const sumXY = points.reduce((s, p) => s + p.x * p.y, 0)
  const sumX2 = points.reduce((s, p) => s + p.x * p.x, 0)
  const denom = n * sumX2 - sumX * sumX

  if (denom === 0) return values.map(() => null)

  const slope     = (n * sumXY - sumX * sumY) / denom
  const intercept = (sumY - slope * sumX) / n

  return values.map((_, i) =>
    Math.round((slope * i + intercept) * 100) / 100,
  )
}

// ---------------------------------------------------------------------------
// Transforms → specific chart shapes
// ---------------------------------------------------------------------------

/**
 * Builds the data array for the Weight vs Calories dual-axis chart.
 * Includes a 7-day rolling average weight line.
 */
export function toWeightCaloriesData(metrics: DailyMetric[]): WeightCaloriesPoint[] {
  const weights  = metrics.map(m => m.weight_kg)
  const avgWeights = rollingAverage(weights, 7)

  return metrics.map((m, i) => ({
    date:              m.date,
    dateLabel:         formatDateLabel(m.date),
    weight_kg:         m.weight_kg,
    weight_7d_avg:     avgWeights[i],
    calories_consumed: m.calories_consumed,
  }))
}

/**
 * Builds the data array for the Sleep vs Energy dual-axis chart.
 * Maps sleep_quality (0-10) and mood (0-10) for the secondary axis.
 */
export function toSleepEnergyData(metrics: DailyMetric[]): SleepEnergyPoint[] {
  return metrics.map(m => ({
    date:          m.date,
    dateLabel:     formatDateLabel(m.date),
    sleep_hours:   m.sleep_hours,
    sleep_quality: m.sleep_quality,
    mood:          m.mood,
  }))
}

/**
 * Builds the data array for the Steps / Water volume bar chart.
 */
export function toStepsWaterData(metrics: DailyMetric[]): StepsWaterPoint[] {
  return metrics.map(m => ({
    date:     m.date,
    dateLabel: formatDateLabel(m.date),
    steps:    m.steps,
    water_ml: m.water_ml ? Math.round(m.water_ml / 100) / 10 : null,  // → litres
  }))
}

/**
 * Builds the data array for the Body Composition chart (Weight + Body Fat %).
 */
export function toBodyCompData(metrics: DailyMetric[]): BodyCompPoint[] {
  return metrics.map(m => ({
    date:          m.date,
    dateLabel:     formatDateLabel(m.date),
    weight_kg:     m.weight_kg,
    body_fat_pct:  m.body_fat_pct,
  }))
}

// ---------------------------------------------------------------------------
// X-axis tick decimation
// Recharts renders every tick by default; on small screens this looks crowded.
// Pass the result to <XAxis ticks={...}>.
// ---------------------------------------------------------------------------

/**
 * Picks at most `maxTicks` evenly-spaced date values from the data array.
 * Always includes the first and last dates.
 */
export function decimateTicks(dates: string[], maxTicks: number): string[] {
  if (dates.length <= maxTicks) return dates
  const result: string[] = [dates[0]]
  const step = (dates.length - 1) / (maxTicks - 1)
  for (let i = 1; i < maxTicks - 1; i++) {
    result.push(dates[Math.round(i * step)])
  }
  result.push(dates[dates.length - 1])
  return result
}

// ---------------------------------------------------------------------------
// Descriptive stats (shown in chart header badges)
// ---------------------------------------------------------------------------

export interface RangeStat {
  min:    number | null
  max:    number | null
  avg:    number | null
  latest: number | null
  delta:  number | null   // latest − first non-null
}

export function computeRangeStat(values: (number | null)[]): RangeStat {
  const nonNull = values.filter((v): v is number => v !== null)
  if (nonNull.length === 0) return { min: null, max: null, avg: null, latest: null, delta: null }

  const min    = Math.min(...nonNull)
  const max    = Math.max(...nonNull)
  const avg    = Math.round((nonNull.reduce((a, b) => a + b, 0) / nonNull.length) * 10) / 10
  const latest = nonNull[nonNull.length - 1]
  const first  = nonNull[0]
  const delta  = Math.round((latest - first) * 10) / 10

  return { min, max, avg, latest, delta }
}
