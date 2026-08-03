'use client'

// =============================================================================
// Coach Analytics Page  —  /coach/analytics
//
// Per-client analytics:
//   • Left sidebar: client roster with compliance colour indicators
//   • Right panel: weight trend, workouts per week, check-in table
// =============================================================================

import React, { useState, useMemo } from 'react'
import { format, subWeeks, startOfWeek } from 'date-fns'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid,
} from 'recharts'
import {
  Users, Dumbbell, ClipboardCheck, AlertTriangle,
  BarChart2, RefreshCw, Scale, TrendingUp, User, ChevronRight,
} from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createClient }             from '@/lib/supabase/client'
import { useClientRoster }          from '@/hooks/use-clients'
import { Skeleton }                 from '@/components/ui/skeleton'
import { Badge }                    from '@/components/ui/badge'
import Link                         from 'next/link'
import { cn }                       from '@/lib/utils'

// =============================================================================
// Types
// =============================================================================

type RosterRow = {
  id:                     string
  status:                 string
  compliance_score:       number
  compliance_streak_days: number
  current_weight_kg:      number | null
  created_at:             string
  profiles: {
    full_name:  string | null
    email:      string
    avatar_url: string | null
  } | null
}

// =============================================================================
// Per-client data hooks
// =============================================================================

function useClientWeightTrend(clientId: string | null) {
  const supabase = createClient()
  return useQuery({
    queryKey: ['analytics-weight', clientId],
    queryFn:  async () => {
      const since = subWeeks(new Date(), 8).toISOString().split('T')[0]
      const { data, error } = await supabase
        .from('daily_metrics')
        .select('date, weight_kg')
        .eq('client_id', clientId!)
        .not('weight_kg', 'is', null)
        .gte('date', since)
        .order('date', { ascending: true })
      if (error) throw new Error(error.message)
      return (data ?? []).map(d => ({
        date:   format(new Date(d.date), 'MMM d'),
        weight: d.weight_kg,
      }))
    },
    enabled: !!clientId,
    staleTime: 1000 * 60 * 5,
  })
}

function useClientWorkoutTrend(clientId: string | null) {
  const supabase = createClient()
  return useQuery({
    queryKey: ['analytics-workouts', clientId],
    queryFn:  async () => {
      const since = subWeeks(new Date(), 8).toISOString()
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('completed_at')
        .eq('client_id', clientId!)
        .not('completed_at', 'is', null)
        .gte('completed_at', since)
      if (error) throw new Error(error.message)

      const weekMap: Record<string, number> = {}
      for (let i = 7; i >= 0; i--) {
        const label = format(startOfWeek(subWeeks(new Date(), i)), 'MMM d')
        weekMap[label] = 0
      }
      for (const row of data ?? []) {
        const label = format(startOfWeek(new Date(row.completed_at!)), 'MMM d')
        if (label in weekMap) weekMap[label]++
      }
      return Object.entries(weekMap).map(([week, workouts]) => ({ week, workouts }))
    },
    enabled: !!clientId,
    staleTime: 1000 * 60 * 5,
  })
}

function useClientCheckins(clientId: string | null) {
  const supabase = createClient()
  return useQuery({
    queryKey: ['analytics-checkins', clientId],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('weekly_checkins')
        .select('id, week_start_date, status, energy_level, stress_level, adherence_training, adherence_nutrition, avg_weight_kg, total_workouts_completed')
        .eq('client_id', clientId!)
        .order('week_start_date', { ascending: false })
        .limit(8)
      if (error) throw new Error(error.message)
      return data ?? []
    },
    enabled: !!clientId,
    staleTime: 1000 * 60 * 2,
  })
}

// =============================================================================
// KPI Tile
// =============================================================================

function KpiTile({ label, value, icon }: { label: string; value: string | number; icon: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-800 text-zinc-400">{icon}</div>
      <p className="text-2xl font-bold tabular-nums text-zinc-100">{value}</p>
      <p className="text-xs font-medium text-zinc-500">{label}</p>
    </div>
  )
}

// =============================================================================
// Client Sidebar Row
// =============================================================================

function ClientRow({ client, selected, onClick }: { client: RosterRow; selected: boolean; onClick: () => void }) {
  const score  = client.compliance_score
  const dot    = score >= 80 ? 'bg-emerald-500' : score >= 60 ? 'bg-amber-500' : 'bg-rose-500'

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
        selected
          ? 'border border-indigo-700/40 bg-indigo-900/30'
          : 'border border-transparent hover:bg-zinc-900/60',
      )}
    >
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold text-zinc-400">
        {client.profiles?.avatar_url
          ? <img src={client.profiles.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
          : (client.profiles?.full_name ?? client.profiles?.email ?? '?').charAt(0).toUpperCase()
        }
        <span className={cn('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-950', dot)} />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-sm font-medium', selected ? 'text-zinc-100' : 'text-zinc-300')}>
          {client.profiles?.full_name ?? client.profiles?.email ?? 'Unknown'}
        </p>
        <p className="text-[10px] text-zinc-600">{score}% compliance</p>
      </div>
      <ChevronRight className={cn('h-3.5 w-3.5 shrink-0', selected ? 'text-indigo-400' : 'text-zinc-700')} />
    </button>
  )
}

// =============================================================================
// Per-client analytics panel
// =============================================================================

function ClientAnalyticsPanel({ client }: { client: RosterRow }) {
  const qc = useQueryClient()
  const { data: weights  = [], isLoading: wLoad  } = useClientWeightTrend(client.id)
  const { data: workouts = [], isLoading: woLoad } = useClientWorkoutTrend(client.id)
  const { data: checkins = [], isLoading: cLoad  } = useClientCheckins(client.id)

  const totalWorkouts    = workouts.reduce((s, w) => s + w.workouts, 0)
  const reviewedCheckins = checkins.filter(c => c.status === 'reviewed').length

  return (
    <div className="min-w-0 flex-1 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-900/50 text-lg font-bold text-indigo-300">
            {client.profiles?.avatar_url
              ? <img src={client.profiles.avatar_url} alt="" className="h-10 w-10 rounded-2xl object-cover" />
              : (client.profiles?.full_name ?? '?').charAt(0).toUpperCase()
            }
          </div>
          <div>
            <h2 className="font-bold text-zinc-100">{client.profiles?.full_name ?? client.profiles?.email}</h2>
            <p className="text-xs text-zinc-600">{client.profiles?.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/coach/clients/${client.id}`}
            className="flex items-center gap-1.5 rounded-xl border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
          >
            <User className="h-3.5 w-3.5" /> View profile
          </Link>
          <button
            onClick={() => {
              qc.invalidateQueries({ queryKey: ['analytics-weight',   client.id] })
              qc.invalidateQueries({ queryKey: ['analytics-workouts', client.id] })
              qc.invalidateQueries({ queryKey: ['analytics-checkins', client.id] })
            }}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-700 text-zinc-500 hover:text-zinc-300"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiTile label="Current weight" value={client.current_weight_kg != null ? `${client.current_weight_kg} kg` : '—'} icon={<Scale className="h-4 w-4" />} />
        <KpiTile label="Compliance"    value={`${client.compliance_score}%`}     icon={<BarChart2 className="h-4 w-4" />} />
        <KpiTile label="Streak"        value={`${client.compliance_streak_days}d`} icon={<TrendingUp className="h-4 w-4" />} />
        <KpiTile label="Workouts (8w)" value={totalWorkouts}                      icon={<Dumbbell className="h-4 w-4" />} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h3 className="mb-4 text-sm font-semibold text-zinc-200">Weight trend (8w)</h3>
          {wLoad ? <Skeleton className="h-[160px] rounded-xl bg-zinc-800" /> :
            weights.length === 0
              ? <div className="flex h-[160px] items-center justify-center text-sm text-zinc-600">No weight data logged</div>
              : (
                <ResponsiveContainer width="100%" height={160}>
                  <LineChart data={weights} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                    <Tooltip
                      contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 10 }}
                      labelStyle={{ color: '#e4e4e7', fontSize: 11 }}
                      itemStyle={{ color: '#a1a1aa', fontSize: 11 }}
                      formatter={(v: number) => [`${v} kg`, 'Weight']}
                    />
                    <Line type="monotone" dataKey="weight" stroke="#6366f1" strokeWidth={2} dot={{ fill: '#6366f1', r: 3 }} name="Weight" />
                  </LineChart>
                </ResponsiveContainer>
              )
          }
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h3 className="mb-4 text-sm font-semibold text-zinc-200">Workouts per week (8w)</h3>
          {woLoad ? <Skeleton className="h-[160px] rounded-xl bg-zinc-800" /> : (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={workouts} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="week" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 10 }}
                  labelStyle={{ color: '#e4e4e7', fontSize: 11 }}
                  itemStyle={{ color: '#a1a1aa', fontSize: 11 }}
                  cursor={{ fill: 'rgba(99,102,241,0.06)' }}
                />
                <Bar dataKey="workouts" fill="#6366f1" radius={[4, 4, 0, 0]} name="Workouts" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Check-ins table */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40">
        <div className="flex items-center gap-2 border-b border-zinc-800 px-5 py-4">
          <ClipboardCheck className="h-4 w-4 text-zinc-500" />
          <h3 className="text-sm font-semibold text-zinc-200">Recent check-ins</h3>
          <span className="ml-auto text-xs text-zinc-600">{reviewedCheckins}/{checkins.length} reviewed</span>
        </div>
        {cLoad ? (
          <div className="space-y-2 p-4">
            {[0,1,2].map(i => <Skeleton key={i} className="h-10 rounded-xl bg-zinc-800" />)}
          </div>
        ) : checkins.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <ClipboardCheck className="mb-2 h-7 w-7 text-zinc-800" />
            <p className="text-sm text-zinc-500">No check-ins yet</p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60">
            {checkins.map(c => (
              <div key={c.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-200">
                    Week of {format(new Date(c.week_start_date), 'MMM d, yyyy')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-600">
                    {c.energy_level           != null && <span>Energy {c.energy_level}/10</span>}
                    {c.stress_level           != null && <span>Stress {c.stress_level}/10</span>}
                    {c.adherence_training     != null && <span>Train {c.adherence_training}/10</span>}
                    {c.adherence_nutrition    != null && <span>Nutrition {c.adherence_nutrition}/10</span>}
                    {c.avg_weight_kg          != null && <span>{c.avg_weight_kg} kg</span>}
                    {c.total_workouts_completed > 0   && <span>{c.total_workouts_completed} workouts</span>}
                  </div>
                </div>
                <Badge className={cn(
                  'shrink-0 text-[10px]',
                  c.status === 'reviewed'
                    ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800/40'
                    : 'bg-amber-950/40 text-amber-400 border-amber-800/40',
                )}>
                  {c.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// Main Page
// =============================================================================

export default function CoachAnalyticsPage() {
  const qc = useQueryClient()
  const { data: rawClients = [], isLoading, isError, isFetching, refetch } = useClientRoster()
  const clients = rawClients as unknown as RosterRow[]

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [search, setSearch]         = useState('')

  const selected = useMemo(() => clients.find(c => c.id === selectedId) ?? null, [clients, selectedId])

  const filtered = useMemo(() => {
    if (!search) return clients
    const q = search.toLowerCase()
    return clients.filter(c =>
      (c.profiles?.full_name ?? '').toLowerCase().includes(q) ||
      (c.profiles?.email ?? '').toLowerCase().includes(q),
    )
  }, [clients, search])

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-6 py-8">

        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
            <p className="mt-1 text-sm text-zinc-500">Select a client to view their detailed stats</p>
          </div>
          <button
            onClick={() => { qc.invalidateQueries({ queryKey: ['client-roster'] }); refetch() }}
            disabled={isFetching}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-700 text-zinc-500 hover:text-zinc-300 disabled:opacity-40"
          >
            <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
          </button>
        </div>

        {isError && (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-red-900/50 bg-red-950/20 px-4 py-3 text-sm text-red-400">
            <AlertTriangle className="h-4 w-4 shrink-0" /> Failed to load client roster.
          </div>
        )}

        <div className="flex gap-6">
          {/* Sidebar */}
          <div className="w-60 shrink-0 space-y-2">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search clients…"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {isLoading ? (
              <div className="space-y-1.5">
                {[0,1,2,3].map(i => <Skeleton key={i} className="h-12 rounded-xl bg-zinc-800" />)}
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-8 text-center text-sm text-zinc-600">No clients found</div>
            ) : (
              <div className="space-y-1">
                {filtered.map(c => (
                  <ClientRow
                    key={c.id}
                    client={c}
                    selected={selectedId === c.id}
                    onClick={() => setSelectedId(c.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Panel */}
          {selected ? (
            <ClientAnalyticsPanel client={selected} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-zinc-800 py-24 text-center">
              <Users className="mb-4 h-12 w-12 text-zinc-800" />
              <p className="text-sm font-medium text-zinc-400">
                {clients.length === 0 ? 'No clients yet' : 'Select a client to view their analytics'}
              </p>
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
