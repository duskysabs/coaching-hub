'use client'

// =============================================================================
// SleepEnergyChart
// Dual-axis ComposedChart:
//   Left  Y-axis — Sleep hours (0–12)  : AreaChart with soft gradient fill
//   Right Y-axis — Mood / Energy (0–10): Line with dots
//   Optional overlay: Sleep Quality (0–10) on the right axis
//
// Mobile optimised same approach as WeightCaloriesChart.
// =============================================================================

import React, { useMemo } from 'react'
import {
  ComposedChart,
  Area,
  Line,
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
  toSleepEnergyData,
  decimateTicks,
  computeRangeStat,
  type DateRange,
  type SleepEnergyPoint,
} from '@/lib/analytics'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Custom Tooltip
// ---------------------------------------------------------------------------

function SleepEnergyTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload as SleepEnergyPoint

  return (
    <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1.5 font-semibold text-zinc-300">{d?.dateLabel}</p>
      {d?.sleep_hours != null && (
        <p className="text-violet-400">
          Sleep: <span className="font-medium">{d.sleep_hours} h</span>
        </p>
      )}
      {d?.sleep_quality != null && (
        <p className="text-sky-400">
          Sleep quality: <span className="font-medium">{d.sleep_quality}/10</span>
        </p>
      )}
      {d?.mood != null && (
        <p className="text-amber-400">
          Mood / Energy: <span className="font-medium">{d.mood}/10</span>
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface SleepEnergyChartProps {
  metrics:    DailyMetric[]
  range:      DateRange
  className?: string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SleepEnergyChart({ metrics, range, className }: SleepEnergyChartProps) {
  const chartData = useMemo(() => {
    const filtered = filterMetricsByRange(metrics, range)
    if (filtered.length === 0) return []
    const start  = filtered[0].date
    const end    = filtered[filtered.length - 1].date
    const filled = fillDateGaps(filtered, start, end)
    return toSleepEnergyData(filled)
  }, [metrics, range])

  const allDates  = chartData.map(d => d.date)
  const xTicks    = decimateTicks(allDates, 6)

  const sleepStat = computeRangeStat(chartData.map(d => d.sleep_hours))
  const moodStat  = computeRangeStat(chartData.map(d => d.mood))

  const hasSleep = chartData.some(d => d.sleep_hours  != null)
  const hasMood  = chartData.some(d => d.mood          != null)
  const hasQuality = chartData.some(d => d.sleep_quality != null)

  if (!hasSleep && !hasMood) {
    return (
      <div className={cn('flex items-center justify-center py-16 text-sm text-zinc-600', className)}>
        No data for this period.
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* ── Stat strip ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-x-6 gap-y-2 px-1">
        {sleepStat.avg !== null && (
          <div className="flex flex-col">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Avg sleep</span>
            <span className="text-sm font-semibold text-zinc-100">{sleepStat.avg} h</span>
          </div>
        )}
        {sleepStat.min !== null && (
          <div className="flex flex-col">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Min sleep</span>
            <span
              className={cn(
                'text-sm font-semibold',
                sleepStat.min < 6 ? 'text-red-400' : 'text-zinc-100',
              )}
            >
              {sleepStat.min} h
            </span>
          </div>
        )}
        {moodStat.avg !== null && (
          <div className="flex flex-col">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Avg mood</span>
            <span className="text-sm font-semibold text-zinc-100">{moodStat.avg}/10</span>
          </div>
        )}
      </div>

      {/* ── Chart ──────────────────────────────────────────────────────── */}
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart
          data={chartData}
          margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
        >
          {/* SVG gradient for sleep area */}
          <defs>
            <linearGradient id="sleepGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#7c3aed" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.03} />
            </linearGradient>
          </defs>

          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#3f3f46"
            vertical={false}
          />

          <XAxis
            dataKey="date"
            ticks={xTicks}
            tickFormatter={iso => {
              const d = new Date(`${iso}T12:00:00Z`)
              return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            }}
            tick={{ fill: '#71717a', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />

          {/* Left Y — Sleep hours */}
          <YAxis
            yAxisId="sleep"
            domain={[0, 12]}
            ticks={[0, 3, 6, 8, 10, 12]}
            tick={{ fill: '#71717a', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={28}
          />

          {/* Right Y — Mood/Quality (0–10 scale) */}
          <YAxis
            yAxisId="mood"
            orientation="right"
            domain={[0, 10]}
            ticks={[0, 2, 4, 6, 8, 10]}
            tick={{ fill: '#71717a', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={22}
          />

          <Tooltip content={<SleepEnergyTooltip />} />

          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
          />

          {/* Sleep area */}
          {hasSleep && (
            <Area
              yAxisId="sleep"
              type="monotone"
              dataKey="sleep_hours"
              name="Sleep (h)"
              stroke="#8b5cf6"     // violet-500
              strokeWidth={2}
              fill="url(#sleepGradient)"
              dot={false}
              connectNulls={false}
            />
          )}

          {/* Sleep quality line (optional) */}
          {hasQuality && (
            <Line
              yAxisId="mood"
              type="monotone"
              dataKey="sleep_quality"
              name="Sleep quality"
              stroke="#38bdf8"     // sky-400
              strokeWidth={1.5}
              dot={{ r: 2, fill: '#38bdf8' }}
              connectNulls={false}
            />
          )}

          {/* Mood / energy line */}
          {hasMood && (
            <Line
              yAxisId="mood"
              type="monotone"
              dataKey="mood"
              name="Mood / Energy"
              stroke="#fbbf24"     // amber-400
              strokeWidth={2}
              dot={{ r: 2.5, fill: '#fbbf24' }}
              activeDot={{ r: 4 }}
              connectNulls={false}
            />
          )}

          {/* 6-hour sleep reference line */}
          <ReferenceLine
            yAxisId="sleep"
            y={6}
            stroke="#ef4444"
            strokeDasharray="4 3"
            strokeWidth={1}
            label={{ value: '6 h target', position: 'insideTopRight', fill: '#ef4444', fontSize: 10 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
