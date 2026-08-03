'use client'

// =============================================================================
// AttentionTable
// Full "Needs Attention" client list with active filter chips, sortable
// columns, compliance bars, and direct routing to client detail pages.
//
// Filter logic: OR — show clients that match ANY of the selected flags.
// When "All" is selected no filter is applied.
// =============================================================================

import React, { useMemo, useState } from 'react'
import { useRouter }                 from 'next/navigation'
import { formatDistanceToNow }       from 'date-fns'
import {
  Dumbbell,
  Scale,
  ClipboardCheck,
  Moon,
  TrendingDown,
  ChevronRight,
  RefreshCw,
}                                    from 'lucide-react'

import { useAttentionFlags, AttentionFlagRow } from '@/hooks/use-clients'
import { cn }                                   from '@/lib/utils'
import { Badge }                                from '@/components/ui/badge'
import { Button }                               from '@/components/ui/button'

// ---------------------------------------------------------------------------
// Filter types
// ---------------------------------------------------------------------------

type AttentionFilter =
  | 'all'
  | 'no_workout'
  | 'no_weight'
  | 'missed_checkin'
  | 'low_sleep'
  | 'low_compliance'

const FILTERS: { key: AttentionFilter; label: string; icon: React.ReactNode }[] = [
  { key: 'all',            label: 'All Clients',     icon: null },
  { key: 'no_workout',     label: 'No Workout',      icon: <Dumbbell     className="h-3 w-3" /> },
  { key: 'no_weight',      label: 'No Weigh-in',     icon: <Scale        className="h-3 w-3" /> },
  { key: 'missed_checkin', label: 'Missed Check-in', icon: <ClipboardCheck className="h-3 w-3" /> },
  { key: 'low_sleep',      label: 'Low Sleep',       icon: <Moon         className="h-3 w-3" /> },
  { key: 'low_compliance', label: 'Low Compliance',  icon: <TrendingDown className="h-3 w-3" /> },
]

// ---------------------------------------------------------------------------
// FlagBadge — compact coloured pill for a single flag
// ---------------------------------------------------------------------------

function FlagBadge({
  active,
  icon,
  label,
  colour,
}: {
  active: boolean
  icon:   React.ReactNode
  label:  string
  colour: string
}) {
  if (!active) return null
  return (
    <span
      title={label}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium',
        colour,
      )}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </span>
  )
}

// ---------------------------------------------------------------------------
// ComplianceBar
// ---------------------------------------------------------------------------

function ComplianceBar({ value }: { value: number }) {
  const clamped = Math.min(100, Math.max(0, value))
  const colour  =
    clamped >= 80
      ? 'bg-emerald-500'
      : clamped >= 60
        ? 'bg-amber-500'
        : 'bg-red-500'

  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={cn('h-full rounded-full transition-all', colour)}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span
        className={cn(
          'w-10 text-right text-xs tabular-nums',
          clamped < 70 ? 'text-red-400 font-semibold' : 'text-zinc-300',
        )}
      >
        {clamped}%
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// RelativeDate helper
// ---------------------------------------------------------------------------

function RelDate({ iso }: { iso: string | null }) {
  if (!iso) return <span className="text-zinc-600">Never</span>
  const label = formatDistanceToNow(new Date(iso), { addSuffix: true })
  return <span className="text-zinc-300">{label}</span>
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface AttentionTableProps {
  initialData: AttentionFlagRow[]
}

export function AttentionTable({ initialData }: AttentionTableProps) {
  const router                     = useRouter()
  const [activeFilter, setFilter]  = useState<AttentionFilter>('all')
  const { data, isLoading, refetch, isFetching } = useAttentionFlags()

  // Use live data when available
  const rows: AttentionFlagRow[] = data ?? initialData

  // Apply filter
  const filtered = useMemo(() => {
    if (activeFilter === 'all') return rows
    return rows.filter(r => {
      switch (activeFilter) {
        case 'no_workout':     return r.flag_no_workout
        case 'no_weight':      return r.flag_no_weight
        case 'missed_checkin': return r.flag_missed_checkin
        case 'low_sleep':      return r.flag_low_sleep
        case 'low_compliance': return r.flag_low_compliance
      }
    })
  }, [rows, activeFilter])

  // Count per filter for badge labels
  const counts: Record<AttentionFilter, number> = useMemo(
    () => ({
      all:            rows.length,
      no_workout:     rows.filter(r => r.flag_no_workout).length,
      no_weight:      rows.filter(r => r.flag_no_weight).length,
      missed_checkin: rows.filter(r => r.flag_missed_checkin).length,
      low_sleep:      rows.filter(r => r.flag_low_sleep).length,
      low_compliance: rows.filter(r => r.flag_low_compliance).length,
    }),
    [rows],
  )

  return (
    <div className="flex flex-col gap-4">
      {/* ── Filter bar ──────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              activeFilter === f.key
                ? 'border-indigo-500 bg-indigo-600/20 text-indigo-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200',
            )}
          >
            {f.icon}
            {f.label}
            <span
              className={cn(
                'ml-0.5 rounded-full px-1.5 py-px text-[10px] tabular-nums',
                activeFilter === f.key
                  ? 'bg-indigo-500/30 text-indigo-200'
                  : 'bg-zinc-800 text-zinc-500',
              )}
            >
              {counts[f.key]}
            </span>
          </button>
        ))}

        <button
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Refresh attention data"
          className="ml-auto flex items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-500 transition-colors hover:border-zinc-600 hover:text-zinc-300 disabled:opacity-50"
        >
          <RefreshCw className={cn('h-3 w-3', isFetching && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {/* ── Table ────────────────────────────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-zinc-800">
        {/* Header */}
        <div className="grid grid-cols-[1fr_auto_auto_auto_auto_auto] items-center gap-4 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          <span>Client</span>
          <span className="hidden md:block">Flags</span>
          <span className="hidden md:block w-36">Last Workout</span>
          <span className="hidden md:block w-28">Last Weigh-in</span>
          <span className="w-32">Compliance</span>
          <span />
        </div>

        {isLoading && (
          <div className="flex items-center justify-center px-4 py-16 text-sm text-zinc-500">
            Loading…
          </div>
        )}

        {!isLoading && filtered.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
            <p className="text-sm font-medium text-zinc-400">
              {activeFilter === 'all'
                ? 'All clients are on track 🎉'
                : 'No clients match this filter.'}
            </p>
          </div>
        )}

        {!isLoading && filtered.map(row => (
          <div
            key={row.client_id}
            onClick={() => router.push(`/coach/clients/${row.client_id}`)}
            role="row"
            tabIndex={0}
            onKeyDown={e => e.key === 'Enter' && router.push(`/coach/clients/${row.client_id}`)}
            className={cn(
              'grid cursor-pointer grid-cols-[1fr_auto_auto_auto_auto_auto] items-center gap-4 border-b border-zinc-800/60',
              'px-4 py-3 transition-colors last:border-b-0',
              'hover:bg-zinc-800/50 focus-visible:bg-zinc-800/50 focus-visible:outline-none',
            )}
          >
            {/* ── Client identity ───────────────────────────────────────── */}
            <div className="flex min-w-0 items-center gap-3">
              {/* Avatar */}
              <div className="relative shrink-0">
                {row.avatar_url ? (
                  <img
                    src={row.avatar_url}
                    alt={row.full_name ?? ''}
                    className="h-9 w-9 rounded-full object-cover ring-1 ring-zinc-700"
                  />
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-700 text-xs font-bold text-zinc-300">
                    {(row.full_name ?? row.email).charAt(0).toUpperCase()}
                  </div>
                )}
                {/* Total flags badge */}
                {row.total_flags > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white ring-1 ring-zinc-950">
                    {row.total_flags}
                  </span>
                )}
              </div>

              {/* Name + email */}
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-zinc-100">
                  {row.full_name ?? '—'}
                </p>
                <p className="truncate text-xs text-zinc-500">{row.email}</p>
              </div>
            </div>

            {/* ── Flag chips ────────────────────────────────────────────── */}
            <div className="hidden items-center gap-1 md:flex">
              <FlagBadge
                active={row.flag_no_workout}
                icon={<Dumbbell className="h-3 w-3" />}
                label="No Workout"
                colour="bg-orange-950/60 text-orange-400 border border-orange-900/40"
              />
              <FlagBadge
                active={row.flag_no_weight}
                icon={<Scale className="h-3 w-3" />}
                label="No Weigh-in"
                colour="bg-yellow-950/60 text-yellow-400 border border-yellow-900/40"
              />
              <FlagBadge
                active={row.flag_missed_checkin}
                icon={<ClipboardCheck className="h-3 w-3" />}
                label="Missed Check-in"
                colour="bg-purple-950/60 text-purple-400 border border-purple-900/40"
              />
              <FlagBadge
                active={row.flag_low_sleep}
                icon={<Moon className="h-3 w-3" />}
                label="Low Sleep"
                colour="bg-blue-950/60 text-blue-400 border border-blue-900/40"
              />
              <FlagBadge
                active={row.flag_low_compliance}
                icon={<TrendingDown className="h-3 w-3" />}
                label="Low Compliance"
                colour="bg-red-950/60 text-red-400 border border-red-900/40"
              />
              {!row.flag_no_workout && !row.flag_no_weight && !row.flag_missed_checkin &&
               !row.flag_low_sleep && !row.flag_low_compliance && (
                <Badge
                  variant="secondary"
                  className="bg-emerald-950/50 text-emerald-500 border border-emerald-900/40 text-[10px]"
                >
                  On track
                </Badge>
              )}
            </div>

            {/* ── Last workout ──────────────────────────────────────────── */}
            <div className="hidden w-36 text-xs md:block">
              <RelDate iso={row.last_workout_at} />
            </div>

            {/* ── Last weigh-in ─────────────────────────────────────────── */}
            <div className="hidden w-28 text-xs md:block">
              <RelDate iso={row.last_weight_date} />
            </div>

            {/* ── Compliance bar ────────────────────────────────────────── */}
            <div className="w-32">
              <ComplianceBar value={row.compliance_score} />
            </div>

            {/* ── View button ───────────────────────────────────────────── */}
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" />
          </div>
        ))}
      </div>
    </div>
  )
}
