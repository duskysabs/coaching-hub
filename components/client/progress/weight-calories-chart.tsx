'use client'

// =============================================================================
// WeightCaloriesChart
// Dual-axis ComposedChart:
//   Left  Y-axis  — Weight (kg)   : line + rolling-average line
//   Right Y-axis  — Calories (kcal): bar
//
// Mobile optimised:
//   • ResponsiveContainer fills 100% width
//   • X-axis tick count is decimated on narrow screens via useMediaQuery
//   • Legend wraps on small viewports
//   • Compact tooltip shows both values simultaneously
// =============================================================================

import React, { useMemo } from 'react'
import {
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts'
import type { DailyMetric } from '@/types'
import {
  filterMetricsByRange,
  fillDateGaps,
  toWeightCaloriesData,
  decimateTicks,
  computeRangeStat,
  type DateRange,
  type WeightCaloriesPoint,
} from '@/lib/analytics'
import { formatDelta } from '@/lib/checkin-summary'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Custom Tooltip
// ---------------------------------------------------------------------------

function WeightCaloriesTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload as WeightCaloriesPoint

  return (
    <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1.5 font-semibold text-zinc-300">{d?.dateLabel ?? label}</p>
      {d?.weight_kg != null && (
        <p className="text-indigo-400">
          Weight: <span className="font-medium">{d.weight_kg} kg</span>
        </p>
      )}
      {d?.weight_7d_avg != null && (
        <p className="text-sky-400">
          7d avg: <span className="font-medium">{d.weight_7d_avg} kg</span>
        </p>
      )}
      {d?.calories_consumed != null && (
        <p className="text-orange-400">
          Calories: <span className="font-medium">{d.calories_consumed.toLocaleString()} kcal</span>
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Stat badge
// ---------------------------------------------------------------------------

function StatBadge({
  label,
  value,
  delta,
  unit,
}: {
  label:  string
  value:  number | null
  delta?: number | null
  unit:   string
}) {
  if (value === null) return null
  const deltaPositive = delta !== null && delta !== undefined && delta > 0
  const dPositive     = deltaPositive

  return (
    <div className="flex flex-col items-start">
      <span className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</span>
      <div className="flex items-baseline gap-1">
        <span className="text-sm font-semibold text-zinc-100">
          {value.toFixed(1)} {unit}
        </span>
        {delta !== null && delta !== undefined && (
          <span
            className={cn(
              'text-[11px] font-medium',
              dPositive ? 'text-red-400' : 'text-emerald-400',
            )}
          >
            {formatDelta(delta, unit)}
          </span>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface WeightCaloriesChartProps {
  metrics:    DailyMetric[]
  range:      DateRange
  className?: string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function WeightCaloriesChart({ metrics, range, className }: WeightCaloriesChartProps) {
  const chartData = useMemo(() => {
    const filtered = filterMetricsByRange(metrics, range)
    if (filtered.length === 0) return []

    const start = filtered[0].date
    const end   = filtered[filtered.length - 1].date
    const filled = fillDateGaps(filtered, start, end)
    return toWeightCaloriesData(filled)
  }, [metrics, range])

  const allDates  = chartData.map(d => d.date)
  const xTicks    = decimateTicks(allDates, 6)   // max 6 ticks always

  const weightStat   = computeRangeStat(chartData.map(d => d.weight_kg))
  const caloriesStat = computeRangeStat(chartData.map(d => d.calories_consumed))

  const hasWeight   = chartData.some(d => d.weight_kg != null)
  const hasCalories = chartData.some(d => d.calories_consumed != null)

  if (!hasWeight && !hasCalories) {
    return (
      <div className={cn('flex items-center justify-center py-16 text-sm text-zinc-600', className)}>
        No data for this period.
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* ── Stat strip ────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-x-6 gap-y-2 px-1">
        <StatBadge
          label="Latest weight"
          value={weightStat.latest}
          delta={weightStat.delta}
          unit="kg"
        />
        <StatBadge
          label="Period avg"
          value={weightStat.avg}
          unit="kg"
        />
        <StatBadge
          label="Avg calories"
          value={caloriesStat.avg}
          unit="kcal"
        />
      </div>

      {/* ── Chart ──────────────────────────────────────────────────────────── */}
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart
          data={chartData}
          margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#3f3f46"     // zinc-700
            vertical={false}
          />

          <XAxis
            dataKey="date"
            ticks={xTicks}
            tickFormatter={iso => {
              const d = new Date(`${iso}T12:00:00Z`)
              return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            }}
            tick={{ fill: '#71717a', fontSize: 11 }}   // zinc-500
            axisLine={false}
            tickLine={false}
          />

          {/* Left Y — Weight */}
          <YAxis
            yAxisId="weight"
            domain={['auto', 'auto']}
            tickFormatter={v => `${v}`}
            tick={{ fill: '#71717a', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={36}
          />

          {/* Right Y — Calories */}
          <YAxis
            yAxisId="calories"
            orientation="right"
            domain={[0, 'auto']}
            tickFormatter={v => `${(v / 1000).toFixed(1)}k`}
            tick={{ fill: '#71717a', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={38}
          />

          <Tooltip content={<WeightCaloriesTooltip />} />

          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
          />

          {/* Calories bars (background first so lines render on top) */}
          <Bar
            yAxisId="calories"
            dataKey="calories_consumed"
            name="Calories (kcal)"
            fill="#f97316"     // orange-500
            fillOpacity={0.25}
            radius={[2, 2, 0, 0]}
            maxBarSize={20}
          />

          {/* Weight raw line */}
          <Line
            yAxisId="weight"
            type="monotone"
            dataKey="weight_kg"
            name="Weight (kg)"
            stroke="#818cf8"   // indigo-400
            strokeWidth={1.5}
            dot={{ r: 2, fill: '#818cf8' }}
            activeDot={{ r: 4 }}
            connectNulls={false}
          />

          {/* Rolling average line — thicker, no dots */}
          <Line
            yAxisId="weight"
            type="monotone"
            dataKey="weight_7d_avg"
            name="7d Average"
            stroke="#38bdf8"   // sky-400
            strokeWidth={2.5}
            dot={false}
            connectNulls
            strokeDasharray="0"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
