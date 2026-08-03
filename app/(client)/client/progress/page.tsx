'use client'

// =============================================================================
// Progress & Analytics Canvas  -  /client/progress
// =============================================================================

import React, { useState, useMemo } from 'react'
import Link from 'next/link'
import {
  ComposedChart, Line, Bar,
  AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from 'recharts'
import {
  TrendingUp, Moon, Camera, AlertCircle, BarChart2,
} from 'lucide-react'
import { Skeleton }          from '@/components/ui/skeleton'
import { cn }                from '@/lib/utils'
import { useAllDailyMetrics, useProgressPhotos, useBatchSignedUrls } from '@/hooks/use-progress'
import type { DailyMetric, PhotoSlot } from '@/types'
import { subDays, format, parseISO }   from 'date-fns'

// ============================================================================
// Helpers
// ============================================================================

type DateRange = '7d' | '30d' | '90d' | 'all'

function rangeStart(range: DateRange): string {
  const today = new Date()
  if (range === '7d')  return subDays(today, 7).toISOString().split('T')[0]
  if (range === '30d') return subDays(today, 30).toISOString().split('T')[0]
  if (range === '90d') return subDays(today, 90).toISOString().split('T')[0]
  return '2000-01-01'
}

function filterByRange(data: DailyMetric[], range: DateRange): DailyMetric[] {
  return data.filter(d => d.date >= rangeStart(range))
}

function fmtDate(iso: string, range: DateRange): string {
  const d = parseISO(iso)
  if (range === '7d') return format(d, 'EEE')
  return format(d, 'MMM d')
}

function avg(arr: (number | null | undefined)[]): number | null {
  const v = arr.filter((x): x is number => x != null)
  return v.length === 0 ? null : v.reduce((a, b) => a + b, 0) / v.length
}

// ============================================================================
// Custom Tooltip
// ============================================================================

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ color: string; name: string; value: number | null }>; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-semibold text-zinc-300">{label}</p>
      {payload.map(p => (
        <p key={p.name} style={{ color: p.color }} className="tabular-nums">
          {p.name}: {p.value != null ? p.value : 'N/A'}
        </p>
      ))}
    </div>
  )
}

// ============================================================================
// Range Filter
// ============================================================================

function RangeFilter({ value, onChange }: { value: DateRange; onChange: (r: DateRange) => void }) {
  return (
    <div className="flex rounded-xl border border-zinc-800 bg-zinc-900/60 p-0.5">
      {(['7d', '30d', '90d', 'all'] as DateRange[]).map(opt => (
        <button
          key={opt}
          onClick={() => onChange(opt)}
          className={cn(
            'flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
            value === opt ? 'bg-indigo-600 text-white' : 'text-zinc-500 hover:text-zinc-300',
          )}
        >{opt === 'all' ? 'All' : opt.toUpperCase()}</button>
      ))}
    </div>
  )
}

// ============================================================================
// Stat Pill
// ============================================================================

function StatPill({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-xl bg-zinc-900/60 px-3 py-2">
      <span className={cn('text-base font-bold tabular-nums', accent ?? 'text-zinc-300')}>{value}</span>
      <span className="text-[10px] text-zinc-600">{label}</span>
    </div>
  )
}

// ============================================================================
// Weight + Calorie Chart
// ============================================================================

function WeightCalorieChart({ data, range }: { data: DailyMetric[]; range: DateRange }) {
  const chart = useMemo(() => filterByRange(data, range).map(d => ({
    date:     fmtDate(d.date, range),
    weight:   d.weight_kg,
    calories: d.calories_consumed,
  })), [data, range])

  const weights = chart.map(d => d.weight).filter((v): v is number => v != null)
  const avgW    = avg(weights)
  const delta   = weights.length >= 2 ? weights[weights.length - 1] - weights[0] : null

  if (chart.length === 0) return (
    <div className="flex flex-col items-center py-12 text-center">
      <BarChart2 className="mb-3 h-8 w-8 text-zinc-800" />
      <p className="text-sm text-zinc-600">No data in this range</p>
      <Link href="/client/metrics" className="mt-2 text-xs text-indigo-400">Log today -&gt;</Link>
    </div>
  )

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <StatPill label="Avg Weight"  value={avgW != null ? `${avgW.toFixed(1)}kg` : 'N/A'}      accent="text-violet-400" />
        <StatPill label={delta != null && delta < 0 ? 'Lost' : 'Gained'} value={delta != null ? `${Math.abs(delta).toFixed(1)}kg` : 'N/A'} accent={delta == null ? 'text-zinc-500' : delta <= 0 ? 'text-emerald-400' : 'text-rose-400'} />
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={chart} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
          <XAxis dataKey="date" tick={{ fill: '#52525b', fontSize: 10 }} tickLine={false} axisLine={false} />
          <YAxis yAxisId="w" orientation="left"  tick={{ fill: '#52525b', fontSize: 10 }} tickLine={false} axisLine={false} domain={['auto','auto']} />
          <YAxis yAxisId="c" orientation="right" tick={{ fill: '#52525b', fontSize: 10 }} tickLine={false} axisLine={false} />
          <Tooltip content={<ChartTooltip />} />
          <Bar  yAxisId="c" dataKey="calories" name="Calories" fill="#6366f1"  fillOpacity={0.25} radius={[3,3,0,0]} />
          <Line yAxisId="w" type="monotone" dataKey="weight" name="Weight (kg)" stroke="#a78bfa" strokeWidth={2} dot={false} connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

// ============================================================================
// Sleep + Energy Chart
// ============================================================================

function SleepEnergyChart({ data, range }: { data: DailyMetric[]; range: DateRange }) {
  const chart = useMemo(() => filterByRange(data, range)
    .filter(d => d.sleep_hours != null || d.mood != null)
    .map(d => ({ date: fmtDate(d.date, range), sleep: d.sleep_hours, energy: d.mood })),
  [data, range])

  if (chart.length === 0) return (
    <div className="flex flex-col items-center py-12 text-center">
      <Moon className="mb-3 h-8 w-8 text-zinc-800" />
      <p className="text-sm text-zinc-600">No sleep/mood data in this range</p>
    </div>
  )

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <StatPill label="Avg Sleep"  value={avg(chart.map(d => d.sleep))  != null ? `${avg(chart.map(d => d.sleep))!.toFixed(1)}h` : 'N/A'} accent="text-indigo-400" />
        <StatPill label="Avg Energy" value={avg(chart.map(d => d.energy)) != null ? `${avg(chart.map(d => d.energy))!.toFixed(1)}/10` : 'N/A'} accent="text-amber-400" />
      </div>
      <p className="mb-1 text-[10px] text-zinc-600 uppercase tracking-wider">Sleep Hours</p>
      <ResponsiveContainer width="100%" height={90}>
        <AreaChart data={chart} margin={{ top: 2, right: 4, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="gSleep" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#818cf8" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#818cf8" stopOpacity={0}    />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
          <XAxis dataKey="date" tick={{ fill: '#52525b', fontSize: 9 }} tickLine={false} axisLine={false} />
          <YAxis domain={[0,12]} tick={{ fill: '#52525b', fontSize: 9 }} tickLine={false} axisLine={false} />
          <Tooltip content={<ChartTooltip />} />
          <Area type="monotone" dataKey="sleep" name="Sleep (h)" stroke="#818cf8" fill="url(#gSleep)" strokeWidth={2} dot={false} connectNulls />
        </AreaChart>
      </ResponsiveContainer>
      <p className="mb-1 mt-3 text-[10px] text-zinc-600 uppercase tracking-wider">Energy / Mood (1-10)</p>
      <ResponsiveContainer width="100%" height={90}>
        <AreaChart data={chart} margin={{ top: 2, right: 4, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="gEnergy" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#fbbf24" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#fbbf24" stopOpacity={0}    />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
          <XAxis dataKey="date" tick={{ fill: '#52525b', fontSize: 9 }} tickLine={false} axisLine={false} />
          <YAxis domain={[1,10]} tick={{ fill: '#52525b', fontSize: 9 }} tickLine={false} axisLine={false} />
          <Tooltip content={<ChartTooltip />} />
          <Area type="monotone" dataKey="energy" name="Energy (1-10)" stroke="#fbbf24" fill="url(#gEnergy)" strokeWidth={2} dot={false} connectNulls />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

// ============================================================================
// Photo Comparison Canvas
// ============================================================================

const SLOTS: { key: PhotoSlot; label: string }[] = [
  { key: 'front', label: 'Front' },
  { key: 'side',  label: 'Side'  },
  { key: 'back',  label: 'Back'  },
]

function PhotoComparisonCanvas() {
  const { data: photos = [], isLoading, error } = useProgressPhotos()
  const [slot,  setSlot]  = useState<PhotoSlot>('front')
  const [dateA, setDateA] = useState<string>('')
  const [dateB, setDateB] = useState<string>('')

  const dates = useMemo(() =>
    [...new Set(photos.filter(p => p.slot === slot).map(p => p.date))].sort().reverse(),
  [photos, slot])

  React.useEffect(() => {
    setDateA(dates[1] ?? dates[0] ?? '')
    setDateB(dates[0] ?? '')
  }, [dates])

  const pA = photos.find(p => p.slot === slot && p.date === dateA)
  const pB = photos.find(p => p.slot === slot && p.date === dateB)
  const paths = [pA?.storage_path, pB?.storage_path].filter((p): p is string => !!p)
  const { data: urls = [] } = useBatchSignedUrls(paths, 3600)

  const urlA = pA ? urls[paths.indexOf(pA.storage_path)] ?? null : null
  const urlB = pB ? urls[paths.indexOf(pB.storage_path)] ?? null : null

  if (isLoading) return (
    <div className="grid grid-cols-2 gap-3">
      <Skeleton className="aspect-[3/4] w-full rounded-2xl bg-zinc-800" />
      <Skeleton className="aspect-[3/4] w-full rounded-2xl bg-zinc-800" />
    </div>
  )

  if (error) return (
    <div className="flex items-start gap-3 rounded-xl border border-red-900/40 bg-red-950/20 px-4 py-3">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
      <p className="text-sm text-red-300">{error.message}</p>
    </div>
  )

  if (photos.length === 0) return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 py-16 text-center">
      <Camera className="mb-3 h-10 w-10 text-zinc-800" />
      <p className="text-sm text-zinc-600">No progress photos yet</p>
      <Link href="/client/photos" className="mt-3 text-xs text-indigo-400">Upload photos -&gt;</Link>
    </div>
  )

  return (
    <div>
      {/* Slot tabs */}
      <div className="mb-4 flex rounded-xl border border-zinc-800 bg-zinc-900/60 p-0.5">
        {SLOTS.map(s => (
          <button
            key={s.key}
            onClick={() => setSlot(s.key)}
            className={cn('flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors', slot === s.key ? 'bg-indigo-600 text-white' : 'text-zinc-500 hover:text-zinc-300')}
          >{s.label}</button>
        ))}
      </div>

      {dates.length < 2 ? (
        <p className="py-8 text-center text-sm text-zinc-600">Need at least 2 {slot} photos to compare</p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'Before', date: dateA, url: urlA, setDate: setDateA },
            { label: 'After',  date: dateB, url: urlB, setDate: setDateB },
          ].map(({ label, date, url, setDate }) => (
            <div key={label} className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500">{label}</span>
                <select
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="max-w-[110px] rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400 outline-none"
                >
                  {dates.map(d => (
                    <option key={d} value={d}>
                      {new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })}
                    </option>
                  ))}
                </select>
              </div>
              {url ? (
                <div className="aspect-[3/4] overflow-hidden rounded-2xl border border-zinc-800">
                  <img src={url} alt={`${label} progress photo`} className="h-full w-full object-cover" />
                </div>
              ) : (
                <div className="aspect-[3/4] flex items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900">
                  <Camera className="h-8 w-8 text-zinc-800" />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ============================================================================
// Page
// ============================================================================

export default function ProgressPage() {
  const [range, setRange] = useState<DateRange>('30d')
  const { data = [], isLoading, error } = useAllDailyMetrics()

  if (isLoading) return (
    <main className="min-h-screen bg-zinc-950 px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-4">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-48 w-full rounded-2xl bg-zinc-800" />)}
      </div>
    </main>
  )

  if (error) return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-4">
      <div className="flex max-w-sm flex-col items-center gap-4 rounded-2xl border border-red-900/50 bg-red-950/20 p-8 text-center">
        <AlertCircle className="h-10 w-10 text-red-400" />
        <p className="text-base font-medium text-red-300">Failed to load analytics</p>
        <p className="text-sm text-red-600">{error.message}</p>
      </div>
    </main>
  )

  if (data.length === 0) return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-center">
      <BarChart2 className="mb-4 h-12 w-12 text-zinc-800" />
      <p className="text-base font-semibold text-zinc-500">No metrics logged yet</p>
      <p className="mt-1 text-sm text-zinc-700">Start logging daily to see progress charts</p>
      <Link href="/client/metrics" className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500">
        Log Today
      </Link>
    </main>
  )

  return (
    <main className="min-h-screen bg-zinc-950 pb-10">
      <div className="mx-auto max-w-2xl px-4 pt-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-zinc-100">Progress</h1>
            <p className="text-sm text-zinc-500">Analytics & photo comparison</p>
          </div>
          <Link href="/client/metrics" className="rounded-xl border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 hover:border-zinc-700">Log today</Link>
        </div>

        <RangeFilter value={range} onChange={setRange} />

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
          <div className="mb-4 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-violet-400" />
            <h2 className="text-sm font-semibold text-zinc-200">Weight &amp; Calories</h2>
          </div>
          <WeightCalorieChart data={data} range={range} />
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
          <div className="mb-4 flex items-center gap-2">
            <Moon className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-200">Sleep &amp; Energy</h2>
          </div>
          <SleepEnergyChart data={data} range={range} />
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
          <div className="mb-4 flex items-center gap-2">
            <Camera className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-zinc-200">Photo Comparison</h2>
          </div>
          <PhotoComparisonCanvas />
        </section>
      </div>
    </main>
  )
}