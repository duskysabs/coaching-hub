'use client'

import React, { useState, useMemo } from 'react'
import Link from 'next/link'
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  TooltipProps,
} from 'recharts'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, TrendingUp, TrendingDown, Minus, Trophy, BarChart2, Activity } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAllDailyMetrics } from '@/hooks/use-progress'
import { createClient }       from '@/lib/supabase/client'
import {
  filterMetricsByRange,
  fillDateGaps,
  toWeightCaloriesData,
  toSleepEnergyData,
  decimateTicks,
  linearTrend,
  type DateRange,
  type WeightCaloriesPoint,
  type SleepEnergyPoint,
} from '@/lib/analytics'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type TabKey = 'weight' | 'calories' | 'volume'

interface VolumePoint {
  week:       string  // "Jun 2"
  weekStart:  string  // YYYY-MM-DD
  volume_kg:  number
  sessions:   number
}

// ─────────────────────────────────────────────────────────────────────────────
// Hooks
// ─────────────────────────────────────────────────────────────────────────────

function useWeeklyVolume(range: DateRange) {
  const supabase = createClient()

  return useQuery<VolumePoint[]>({
    queryKey: ['weekly-volume', range],
    queryFn:  async () => {
      const n = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 365
      const cutoff = new Date()
      cutoff.setDate(cutoff.getDate() - n)
      const cutoffStr = cutoff.toISOString().split('T')[0]

      const { data, error } = await supabase
        .from('workout_sessions')
        .select('started_at, total_volume_kg')
        .gte('started_at', `${cutoffStr}T00:00:00Z`)
        .not('total_volume_kg', 'is', null)
        .order('started_at', { ascending: true })

      if (error) throw new Error(error.message)

      // Group by ISO week start (Monday)
      const byWeek: Record<string, { volume: number; sessions: number }> = {}
      for (const s of data ?? []) {
        const d   = new Date(s.started_at)
        const day = d.getUTCDay()
        const diff = day === 0 ? -6 : 1 - day
        d.setUTCDate(d.getUTCDate() + diff)
        const wk = d.toISOString().split('T')[0]
        if (!byWeek[wk]) byWeek[wk] = { volume: 0, sessions: 0 }
        byWeek[wk].volume   += s.total_volume_kg ?? 0
        byWeek[wk].sessions += 1
      }

      return Object.entries(byWeek)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([weekStart, v]) => ({
          week:      new Date(`${weekStart}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          weekStart,
          volume_kg: Math.round(v.volume),
          sessions:  v.sessions,
        }))
    },
    staleTime: 1000 * 60 * 5,
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Custom tooltip
// ─────────────────────────────────────────────────────────────────────────────

function DarkTooltip({
  active,
  payload,
  label,
  formatter,
}: TooltipProps<number, string> & {
  formatter?: (name: string, value: number) => string
}) {
  if (!active || !payload?.length) return null

  return (
    <div className="min-w-[140px] rounded-xl border border-zinc-700 bg-zinc-900 p-3 shadow-2xl">
      <p className="mb-2 text-[11px] font-semibold text-zinc-500">{label}</p>
      {payload.map(entry => {
        if (entry.value == null) return null
        const display = formatter
          ? formatter(entry.name ?? '', entry.value as number)
          : `${entry.value}`
        return (
          <div key={entry.name} className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              <span className="text-[11px] text-zinc-500 capitalize">
                {entry.name?.replace(/_/g, ' ')}
              </span>
            </div>
            <span className="text-xs font-bold tabular-nums text-zinc-100">{display}</span>
          </div>
        )
      })}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Summary micro-cards
// ─────────────────────────────────────────────────────────────────────────────

function SummaryCard({
  label,
  value,
  sub,
  trend,
  icon: Icon,
}: {
  label:  string
  value:  string
  sub?:   string
  trend?: 'up' | 'down' | 'flat'
  icon:   React.ElementType
}) {
  const TrendIcon  = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : Minus
  const trendColor = trend === 'up' ? 'text-emerald-400' : trend === 'down' ? 'text-rose-400' : 'text-zinc-600'

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-center justify-between">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-800/30 bg-indigo-950/40">
          <Icon className="h-4 w-4 text-indigo-400" />
        </div>
        {trend && (
          <TrendIcon className={cn('h-4 w-4', trendColor)} />
        )}
      </div>
      <div>
        <p className="text-xl font-black tracking-tight text-zinc-50">{value}</p>
        <p className="mt-0.5 text-xs font-semibold text-zinc-500">{label}</p>
        {sub && <p className="mt-1 text-[11px] text-zinc-700">{sub}</p>}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Range selector
// ─────────────────────────────────────────────────────────────────────────────

const RANGES: { key: DateRange; label: string }[] = [
  { key: '7d',  label: '7D'  },
  { key: '30d', label: '30D' },
  { key: '90d', label: '90D' },
  { key: 'all', label: 'All' },
]

function RangeSelector({
  value,
  onChange,
}: {
  value:    DateRange
  onChange: (r: DateRange) => void
}) {
  return (
    <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1">
      {RANGES.map(r => (
        <button
          key={r.key}
          type="button"
          onClick={() => onChange(r.key)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-150',
            value === r.key
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-zinc-500 hover:text-zinc-300',
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Tab — Weight Tracking
// ─────────────────────────────────────────────────────────────────────────────

function WeightTab({ range }: { range: DateRange }) {
  const { data: rawMetrics = [], isLoading } = useAllDailyMetrics()

  const chartData: WeightCaloriesPoint[] = useMemo(() => {
    const filtered = filterMetricsByRange(rawMetrics, range)
    if (filtered.length === 0) return []
    const filled = fillDateGaps(filtered, filtered[0].date, filtered[filtered.length - 1].date)
    return toWeightCaloriesData(filled)
  }, [rawMetrics, range])

  const weights    = chartData.map(d => d.weight_kg).filter((v): v is number => v !== null)
  const trendLine  = useMemo(() => linearTrend(chartData.map(d => d.weight_kg)), [chartData])
  const withTrend  = chartData.map((d, i) => ({ ...d, trend: trendLine[i] }))

  const minW   = weights.length ? Math.min(...weights) : 0
  const maxW   = weights.length ? Math.max(...weights) : 0
  const latestW = weights.at(-1) ?? null
  const firstW  = weights[0]    ?? null
  const delta   = latestW != null && firstW != null ? latestW - firstW : null

  const ticks = decimateTicks(chartData.map(d => d.dateLabel), 7)

  if (isLoading) return <ChartSkeleton />

  if (chartData.length === 0) {
    return <EmptyState message="No weight data logged in this period." />
  }

  return (
    <div className="space-y-4">
      {/* Chart */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
              Bodyweight
            </p>
            {latestW != null && (
              <p className="mt-1 text-3xl font-black tracking-tighter text-zinc-50">
                {latestW}
                <span className="ml-1 text-base font-semibold text-zinc-600">kg</span>
              </p>
            )}
          </div>
          {delta != null && (
            <div
              className={cn(
                'flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold',
                delta < 0
                  ? 'border-emerald-800/40 bg-emerald-950/40 text-emerald-400'
                  : delta > 0
                  ? 'border-rose-800/40 bg-rose-950/40 text-rose-400'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-500',
              )}
            >
              {delta < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : delta > 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
              {delta > 0 ? '+' : ''}{delta.toFixed(1)} kg
            </div>
          )}
        </div>

        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={withTrend} margin={{ top: 10, right: 4, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="weightGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%"   stopColor="#6366f1" stopOpacity={0.35} />
                <stop offset="85%"  stopColor="#6366f1" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="avgGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%"   stopColor="#10b981" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#10b981" stopOpacity={0}   />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="dateLabel"
              ticks={ticks}
              tick={{ fontSize: 10, fill: '#52525b' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={['auto', 'auto']}
              tick={{ fontSize: 10, fill: '#52525b' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={v => `${v}`}
            />
            <Tooltip
              content={props => (
                <DarkTooltip
                  {...props}
                  formatter={(name, v) =>
                    name.includes('avg') || name === 'weight_7d_avg'
                      ? `${v} kg (7d avg)`
                      : `${v} kg`
                  }
                />
              )}
            />
            <Area
              type="monotone"
              dataKey="weight_kg"
              name="weight_kg"
              stroke="#6366f1"
              strokeWidth={2}
              fill="url(#weightGrad)"
              dot={false}
              connectNulls={false}
            />
            <Area
              type="monotone"
              dataKey="weight_7d_avg"
              name="weight_7d_avg"
              stroke="#10b981"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              fill="none"
              dot={false}
              connectNulls
            />
          </AreaChart>
        </ResponsiveContainer>

        {/* Legend */}
        <div className="mt-3 flex items-center gap-5 border-t border-zinc-800 pt-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
            <span className="text-[11px] text-zinc-600">Daily weight</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="block h-px w-5 border-t-2 border-dashed border-emerald-500" />
            <span className="text-[11px] text-zinc-600">7-day average</span>
          </div>
        </div>
      </div>

      {/* Summary micro-cards */}
      <div className="grid grid-cols-3 gap-4">
        <SummaryCard
          icon={TrendingUp}
          label="Net Trend Change"
          value={delta != null ? `${delta > 0 ? '+' : ''}${delta.toFixed(1)} kg` : '—'}
          sub={`Over ${range === 'all' ? 'all time' : range}`}
          trend={delta == null ? undefined : delta < 0 ? 'down' : delta > 0 ? 'up' : 'flat'}
        />
        <SummaryCard
          icon={Trophy}
          label="Lowest Recorded"
          value={weights.length ? `${minW} kg` : '—'}
          sub="Personal best"
        />
        <SummaryCard
          icon={Activity}
          label="Logging Rate"
          value={chartData.length ? `${Math.round((weights.length / chartData.length) * 100)}%` : '—'}
          sub={`${weights.length} of ${chartData.length} days`}
          trend={weights.length / chartData.length >= 0.7 ? 'up' : 'down'}
        />
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Tab — Caloric Adherence
// ─────────────────────────────────────────────────────────────────────────────

function CaloriesTab({ range }: { range: DateRange }) {
  const { data: rawMetrics = [], isLoading } = useAllDailyMetrics()

  const chartData: WeightCaloriesPoint[] = useMemo(() => {
    const filtered = filterMetricsByRange(rawMetrics, range)
    if (filtered.length === 0) return []
    const filled = fillDateGaps(filtered, filtered[0].date, filtered[filtered.length - 1].date)
    return toWeightCaloriesData(filled)
  }, [rawMetrics, range])

  const calories  = chartData.map(d => d.calories_consumed).filter((v): v is number => v !== null)
  const avgCals   = calories.length ? Math.round(calories.reduce((a, b) => a + b, 0) / calories.length) : 0
  const maxCals   = calories.length ? Math.max(...calories) : 0
  const ticks     = decimateTicks(chartData.map(d => d.dateLabel), 7)
  const TARGET    = 2400

  if (isLoading) return <ChartSkeleton />
  if (chartData.length === 0) return <EmptyState message="No calorie data logged in this period." />

  const adherence = calories.length
    ? Math.round((calories.filter(c => Math.abs(c - TARGET) / TARGET <= 0.1).length / calories.length) * 100)
    : 0

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-600">Caloric Intake</p>
            {avgCals > 0 && (
              <p className="mt-1 text-3xl font-black tracking-tighter text-zinc-50">
                {avgCals.toLocaleString()}
                <span className="ml-1 text-base font-semibold text-zinc-600">kcal avg</span>
              </p>
            )}
          </div>
          <div className="rounded-xl border border-indigo-800/30 bg-indigo-950/40 px-3 py-1.5 text-xs font-bold text-indigo-400">
            Target {TARGET.toLocaleString()} kcal
          </div>
        </div>

        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={chartData} margin={{ top: 10, right: 4, left: -10, bottom: 0 }}>
            <defs>
              <linearGradient id="calGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%"   stopColor="#f59e0b" stopOpacity={0.4} />
                <stop offset="90%"  stopColor="#f59e0b" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="dateLabel"
              ticks={ticks}
              tick={{ fontSize: 10, fill: '#52525b' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#52525b' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={v => `${(v / 1000).toFixed(1)}k`}
            />
            <Tooltip
              content={props => (
                <DarkTooltip
                  {...props}
                  formatter={(_, v) => `${v.toLocaleString()} kcal`}
                />
              )}
            />
            <ReferenceLine
              y={TARGET}
              stroke="#6366f1"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              label={{ value: 'Target', fontSize: 10, fill: '#6366f1', position: 'right' }}
            />
            <Area
              type="monotone"
              dataKey="calories_consumed"
              name="calories"
              stroke="#f59e0b"
              strokeWidth={2}
              fill="url(#calGrad)"
              dot={false}
              connectNulls={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <SummaryCard
          icon={Activity}
          label="Target Adherence"
          value={`${adherence}%`}
          sub="±10% of target days"
          trend={adherence >= 70 ? 'up' : 'down'}
        />
        <SummaryCard
          icon={Trophy}
          label="Highest Intake Day"
          value={maxCals > 0 ? `${maxCals.toLocaleString()}` : '—'}
          sub="kcal peak"
        />
        <SummaryCard
          icon={BarChart2}
          label="Days Logged"
          value={`${calories.length}`}
          sub={`of ${chartData.length} days`}
          trend={calories.length / Math.max(chartData.length, 1) >= 0.7 ? 'up' : 'down'}
        />
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Tab — Volume Load
// ─────────────────────────────────────────────────────────────────────────────

function VolumeTab({ range }: { range: DateRange }) {
  const { data: volumeData = [], isLoading } = useWeeklyVolume(range)

  const totalSessions = volumeData.reduce((n, w) => n + w.sessions, 0)
  const totalVolume   = volumeData.reduce((n, w) => n + w.volume_kg, 0)
  const peakWeek      = volumeData.reduce<VolumePoint | null>((best, w) =>
    !best || w.volume_kg > best.volume_kg ? w : best, null)
  const avgVol        = volumeData.length ? Math.round(totalVolume / volumeData.length) : 0

  if (isLoading) return <ChartSkeleton />
  if (volumeData.length === 0) return <EmptyState message="No workout sessions logged in this period." />

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-600">Weekly Volume Load</p>
          {avgVol > 0 && (
            <p className="mt-1 text-3xl font-black tracking-tighter text-zinc-50">
              {avgVol.toLocaleString()}
              <span className="ml-1 text-base font-semibold text-zinc-600">kg avg / week</span>
            </p>
          )}
        </div>

        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={volumeData} margin={{ top: 10, right: 4, left: -10, bottom: 0 }}>
            <defs>
              <linearGradient id="volGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%"   stopColor="#6366f1" stopOpacity={0.9} />
                <stop offset="100%" stopColor="#6366f1" stopOpacity={0.4} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="week"
              tick={{ fontSize: 10, fill: '#52525b' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#52525b' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={v => `${(v / 1000).toFixed(0)}k`}
            />
            <Tooltip
              content={props => (
                <DarkTooltip
                  {...props}
                  formatter={(name, v) =>
                    name === 'volume_kg'
                      ? `${v.toLocaleString()} kg`
                      : `${v} sessions`
                  }
                />
              )}
            />
            <Bar
              dataKey="volume_kg"
              name="volume_kg"
              fill="url(#volGrad)"
              radius={[6, 6, 0, 0]}
              maxBarSize={52}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <SummaryCard
          icon={Activity}
          label="Total Workouts"
          value={`${totalSessions}`}
          sub={`in selected range`}
          trend={totalSessions > 0 ? 'up' : 'flat'}
        />
        <SummaryCard
          icon={Trophy}
          label="Peak Week Volume"
          value={peakWeek ? `${peakWeek.volume_kg.toLocaleString()} kg` : '—'}
          sub={peakWeek?.week ?? ''}
        />
        <SummaryCard
          icon={BarChart2}
          label="Avg Weekly Volume"
          value={avgVol > 0 ? `${avgVol.toLocaleString()} kg` : '—'}
          sub={`across ${volumeData.length} weeks`}
        />
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Utility components
// ─────────────────────────────────────────────────────────────────────────────

function ChartSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-64 animate-pulse rounded-2xl bg-zinc-900" />
      <div className="grid grid-cols-3 gap-4">
        {[0, 1, 2].map(i => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-zinc-900" />
        ))}
      </div>
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-zinc-800 py-20 text-center">
      <BarChart2 className="h-10 w-10 text-zinc-800" />
      <p className="text-sm font-medium text-zinc-600">{message}</p>
      <p className="text-xs text-zinc-700">Log your daily data to start seeing trends here.</p>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string }[] = [
  { key: 'weight',   label: 'Bodyweight Tracking' },
  { key: 'calories', label: 'Caloric Adherence'   },
  { key: 'volume',   label: 'Volume Load'          },
]

export default function AnalyticsPage() {
  const [tab,   setTab]   = useState<TabKey>('weight')
  const [range, setRange] = useState<DateRange>('30d')

  return (
    <div className="min-h-screen bg-zinc-950">
      {/* ─── Header ─────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/60 bg-zinc-950/95 backdrop-blur-sm">
        <div className="mx-auto max-w-3xl px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/client/checkins"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-500 transition-colors hover:text-zinc-300"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-base font-bold tracking-tight text-zinc-100">
                Performance Analytics
              </h1>
              <p className="text-xs text-zinc-600">Track your progress over time</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        {/* ─── Tab switcher ──────────────────────────────────────────── */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900 p-1">
            {TABS.map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  'whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition-all duration-150',
                  tab === t.key
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-300',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <RangeSelector value={range} onChange={setRange} />
        </div>

        {/* ─── Chart panel ───────────────────────────────────────────── */}
        {tab === 'weight'   && <WeightTab   range={range} />}
        {tab === 'calories' && <CaloriesTab range={range} />}
        {tab === 'volume'   && <VolumeTab   range={range} />}

        <div className="h-8" />
      </main>
    </div>
  )
}
