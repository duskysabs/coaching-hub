'use client'

// =============================================================================
// ChartsDashboard
// Orchestrates all progress charts with a shared date-range picker.
// Fetches daily_metrics once and pipes the data to each chart.
//
// Tabs: Weight & Calories  |  Sleep & Energy
// Each tab preserves the selected date range.
// =============================================================================

import React, { useState } from 'react'
import { useAllDailyMetrics } from '@/hooks/use-progress'
import { DateRangePicker }    from './date-range-picker'
import { WeightCaloriesChart } from './weight-calories-chart'
import { SleepEnergyChart }   from './sleep-energy-chart'
import type { DateRange }     from '@/lib/analytics'
import { cn }                 from '@/lib/utils'
import { Skeleton }           from '@/components/ui/skeleton'

// ---------------------------------------------------------------------------
// Tab types
// ---------------------------------------------------------------------------

type ChartTab = 'weight' | 'sleep'

const TABS: { key: ChartTab; label: string }[] = [
  { key: 'weight', label: 'Weight & Calories' },
  { key: 'sleep',  label: 'Sleep & Energy'    },
]

// ---------------------------------------------------------------------------
// Chart card wrapper
// ---------------------------------------------------------------------------

function ChartCard({
  title,
  children,
  headerRight,
  className,
}: {
  title:        string
  children:     React.ReactNode
  headerRight?: React.ReactNode
  className?:   string
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-zinc-800 bg-zinc-900 px-4 pb-4 pt-3',
        className,
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-200">{title}</h3>
        {headerRight}
      </div>
      {children}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Loading skeleton
// ---------------------------------------------------------------------------

function ChartSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex gap-4">
        <Skeleton className="h-8 w-24 rounded-md bg-zinc-800" />
        <Skeleton className="h-8 w-24 rounded-md bg-zinc-800" />
      </div>
      <Skeleton className="h-[260px] w-full rounded-lg bg-zinc-800" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ChartsDashboard() {
  const [activeTab, setActiveTab] = useState<ChartTab>('weight')
  const [range, setRange]         = useState<DateRange>('30d')

  const { data: metrics, isLoading, isError } = useAllDailyMetrics()

  if (isLoading) return <ChartSkeleton />

  if (isError) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 py-16 text-sm text-red-400">
        Failed to load metrics. Please refresh the page.
      </div>
    )
  }

  const hasAnyData = (metrics ?? []).length > 0

  return (
    <div className="flex flex-col gap-6">
      {/* ── Tab + range picker row ────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Tabs */}
        <div
          role="tablist"
          className="inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-0.5"
        >
          {TABS.map(t => (
            <button
              key={t.key}
              role="tab"
              aria-selected={activeTab === t.key}
              onClick={() => setActiveTab(t.key)}
              className={cn(
                'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
                activeTab === t.key
                  ? 'bg-zinc-700 text-zinc-100 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-300',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Date range */}
        <DateRangePicker value={range} onChange={setRange} />
      </div>

      {/* ── Chart panel ──────────────────────────────────────────────── */}
      {!hasAnyData ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 py-20 text-center">
          <p className="text-sm font-medium text-zinc-400">No metric data yet.</p>
          <p className="text-xs text-zinc-600">
            Start logging your daily metrics to see trends here.
          </p>
        </div>
      ) : (
        <>
          {/* Weight & Calories tab */}
          {activeTab === 'weight' && (
            <ChartCard title="Weight Trend vs. Calorie Intake">
              <WeightCaloriesChart metrics={metrics ?? []} range={range} />
            </ChartCard>
          )}

          {/* Sleep & Energy tab */}
          {activeTab === 'sleep' && (
            <ChartCard title="Sleep vs. Mood / Energy">
              <SleepEnergyChart metrics={metrics ?? []} range={range} />
            </ChartCard>
          )}
        </>
      )}
    </div>
  )
}
