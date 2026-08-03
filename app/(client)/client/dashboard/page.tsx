// =============================================================================
// Client Dashboard  —  /client/dashboard
// Server Component: fetches all command-centre data then renders a grid of
// summary cards.  Fast first paint; stale-while-revalidate every 60 s.
// =============================================================================

import { redirect }     from 'next/navigation'
import Link             from 'next/link'
import { createClient } from '@/lib/supabase/server'
import {
  Dumbbell, Scale, TrendingUp, TrendingDown, Minus,
  Flame, Beef, Wheat, Droplets, ClipboardCheck,
  BarChart2, Zap, ChevronRight, CalendarCheck,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import type {
  Client, DailyMetric, WeeklyCheckin, AssignedProgram, ProgramSnapshot,
} from '@/types'
import { cn } from '@/lib/utils'

export const dynamic    = 'force-dynamic'
export const revalidate = 60

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isoToday(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function mondayOfWeek(date: Date = new Date()): string {
  const d    = new Date(date)
  const day  = d.getDay()               // 0 = Sun … 6 = Sat, local
  const diff = day === 0 ? -6 : 1 - day // shift back to Monday
  d.setDate(d.getDate() + diff)
  const y  = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  return `${y}-${mo}-${da}`
}

function nextMondayAfter(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 7)
  return d.toISOString().split('T')[0]
}

function resolveProgramDay(
  startDateIso: string,
  totalWeeks: number,
): { weekNumber: number; dayNumber: number } | null {
  const start = new Date(startDateIso)
  const today = new Date(isoToday())
  start.setHours(0, 0, 0, 0)
  today.setHours(0, 0, 0, 0)
  const daysElapsed = Math.floor((today.getTime() - start.getTime()) / 86_400_000)
  if (daysElapsed < 0 || daysElapsed >= totalWeeks * 7) return null
  return {
    weekNumber: Math.floor(daysElapsed / 7) + 1,
    dayNumber:  (daysElapsed % 7) + 1,
  }
}

function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric',
  })
}

function avg(nums: (number | null)[]): number | null {
  const valid = nums.filter((n): n is number => n !== null)
  return valid.length === 0 ? null : valid.reduce((a, b) => a + b, 0) / valid.length
}

// ---------------------------------------------------------------------------
// Sub-components (all inline — no round-trips)
// ---------------------------------------------------------------------------

function StatCard({
  label, value, sub, icon: Icon, accent = 'zinc', href,
}: {
  label:   string
  value:   React.ReactNode
  sub?:    React.ReactNode
  icon:    React.FC<{ className?: string }>
  accent?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet' | 'zinc' | 'cyan'
  href?:   string
}) {
  const accentMap: Record<string, string> = {
    indigo: 'bg-indigo-500/10 text-indigo-400  border-indigo-500/20',
    emerald:'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    amber:  'bg-amber-500/10  text-amber-400   border-amber-500/20',
    rose:   'bg-rose-500/10   text-rose-400    border-rose-500/20',
    violet: 'bg-violet-500/10 text-violet-400  border-violet-500/20',
    zinc:   'bg-zinc-800      text-zinc-400    border-zinc-700',
    cyan:   'bg-cyan-500/10   text-cyan-400    border-cyan-500/20',
  }

  const inner = (
    <div className={cn(
      'flex flex-col gap-3 rounded-2xl border p-5 transition-colors',
      accentMap[accent],
      href && 'hover:brightness-110 cursor-pointer',
    )}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider opacity-70">{label}</span>
        <Icon className="h-4 w-4 opacity-70" />
      </div>
      <div className="text-2xl font-bold text-zinc-100">{value}</div>
      {sub && <div className="text-xs text-zinc-500">{sub}</div>}
    </div>
  )

  return href ? <Link href={href}>{inner}</Link> : inner
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function ClientDashboardPage() {
  const supabase = await createClient()

  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect('/login?next=/client/dashboard')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'client') redirect('/coach/dashboard')

  const { data: client } = await supabase
    .from('clients')
    .select('id, current_weight_kg, compliance_score, compliance_streak_days')
    .eq('profile_id', user.id)
    .single()

  if (!client) redirect('/login')

  const today     = isoToday()
  const weekStart = mondayOfWeek()

  // ── Parallel data fetches ──────────────────────────────────────────────────

  const [
    { data: todayMetric },
    { data: weekMetrics },
    { data: lastCheckin },
    { data: activeProgram },
  ] = await Promise.all([
    // Today's metric row (weight, macros)
    supabase
      .from('daily_metrics')
      .select('*')
      .eq('client_id', client.id)
      .eq('date', today)
      .maybeSingle(),

    // This week's metrics for weekly avg
    supabase
      .from('daily_metrics')
      .select('weight_kg, calories_consumed')
      .eq('client_id', client.id)
      .gte('date', weekStart)
      .lte('date', today),

    // Most recent check-in
    supabase
      .from('weekly_checkins')
      .select('week_start_date, status')
      .eq('client_id', client.id)
      .order('week_start_date', { ascending: false })
      .limit(1)
      .maybeSingle(),

    // Active assigned program
    supabase
      .from('assigned_programs')
      .select('id, program_snapshot, current_week, current_day, start_date')
      .eq('client_id', client.id)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  // ── Derived values ─────────────────────────────────────────────────────────

  const currentWeight = todayMetric?.weight_kg ?? client.current_weight_kg
  const weekWeights   = (weekMetrics ?? []).map(r => r.weight_kg)
  const weeklyAvgWeight = avg(weekWeights)

  // Weight trend: compare this-week avg to prev week's last known weight
  const { data: prevWeekMetric } = await supabase
    .from('daily_metrics')
    .select('weight_kg')
    .eq('client_id', client.id)
    .lt('date', weekStart)
    .not('weight_kg', 'is', null)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle()

  const prevWeight = prevWeekMetric?.weight_kg ?? null
  const trendDelta = weeklyAvgWeight !== null && prevWeight !== null
    ? weeklyAvgWeight - prevWeight
    : null

  // Today's assigned workout from program snapshot
  let todayWorkout: { name: string; exerciseCount: number; templateId: string | null } | null = null
  if (activeProgram) {
    const snap     = activeProgram.program_snapshot as unknown as ProgramSnapshot
    const totalWeeks = snap.duration_weeks ?? snap.weeks.length
    const resolved = resolveProgramDay(activeProgram.start_date, totalWeeks)
    if (resolved) {
      const week = snap.weeks.find(w => w.week_number === resolved.weekNumber)
      const day  = week?.days.find(d => d.day_number  === resolved.dayNumber)
      if (day && !day.is_rest_day && day.template) {
        todayWorkout = {
          name:          day.template.name,
          exerciseCount: day.template.exercises.length,
          templateId:    day.template.id,
        }
      }
    }
  }

  // Next check-in date: the Monday after the last submitted check-in
  const nextCheckinDate = lastCheckin
    ? nextMondayAfter(lastCheckin.week_start_date)
    : weekStart

  const checkinSubmittedThisWeek = lastCheckin?.week_start_date === weekStart

  const firstName = profile?.full_name?.split(' ')[0] ?? 'there'

  return (
    <main className="min-h-screen bg-zinc-950 pb-8 text-zinc-100">
      <div className="mx-auto max-w-2xl px-4 pt-8 sm:px-6">

        {/* ── Greeting ─────────────────────────────────────────────────── */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Hey, {firstName} 👋
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>
        </div>

        {/* ── Today's Workout banner ───────────────────────────────────── */}
        {todayWorkout ? (
          <div className="mb-6 overflow-hidden rounded-2xl border border-indigo-500/30 bg-indigo-950/30">
            <div className="flex items-center justify-between px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20">
                  <Dumbbell className="h-5 w-5 text-indigo-400" />
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                    Today's Workout
                  </p>
                  <p className="text-base font-semibold text-zinc-100">{todayWorkout.name}</p>
                  <p className="text-xs text-zinc-500">{todayWorkout.exerciseCount} exercises</p>
                </div>
              </div>
              <Link
                href={`/client/workouts/log${todayWorkout.templateId ? `?templateId=${todayWorkout.templateId}` : ''}`}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 active:bg-indigo-700"
              >
                Start <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 px-5 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800">
              <Dumbbell className="h-5 w-5 text-zinc-500" />
            </div>
            <div>
              <p className="text-sm font-medium text-zinc-400">No workout assigned today</p>
              <p className="text-xs text-zinc-600">Check with your coach for your program</p>
            </div>
            <Link
              href="/client/workouts/log"
              className="ml-auto text-xs text-indigo-400 hover:text-indigo-300"
            >
              Log anyway →
            </Link>
          </div>
        )}

        {/* ── Metrics grid ────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2">

          {/* Current weight */}
          <StatCard
            label="Weight"
            icon={Scale}
            accent="indigo"
            value={currentWeight != null ? `${currentWeight.toFixed(1)} kg` : '—'}
            sub="Logged today"
            href="/client/metrics"
          />

          {/* Weekly average weight */}
          <StatCard
            label="7-Day Avg"
            icon={BarChart2}
            accent="violet"
            value={weeklyAvgWeight != null ? `${weeklyAvgWeight.toFixed(1)} kg` : '—'}
            sub={weekWeights.filter(Boolean).length > 0
              ? `${weekWeights.filter(Boolean).length} readings`
              : 'No data yet'}
          />

          {/* Weight trend */}
          <StatCard
            label="Weight Trend"
            icon={trendDelta === null ? Minus : trendDelta > 0 ? TrendingUp : TrendingDown}
            accent={trendDelta === null ? 'zinc' : trendDelta > 0 ? 'rose' : 'emerald'}
            value={
              trendDelta === null
                ? '—'
                : `${trendDelta > 0 ? '+' : ''}${trendDelta.toFixed(1)} kg`
            }
            sub="vs. previous week"
          />

          {/* Compliance */}
          <StatCard
            label="Compliance"
            icon={Zap}
            accent="amber"
            value={`${client.compliance_score ?? 0}%`}
            sub={`${client.compliance_streak_days ?? 0}-day streak`}
            href="/client/progress"
          />

        </div>

        {/* ── Today's macros ───────────────────────────────────────────── */}
        <div className="mt-3">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
            <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Today's Nutrition
            </p>
            {todayMetric && (todayMetric.calories_consumed ?? todayMetric.protein_g) ? (
              <div className="grid grid-cols-4 gap-3">
                {[
                  { label: 'Calories', value: todayMetric.calories_consumed, unit: 'kcal', icon: Flame,    accent: 'text-orange-400' },
                  { label: 'Protein',  value: todayMetric.protein_g,         unit: 'g',    icon: Beef,     accent: 'text-rose-400'   },
                  { label: 'Carbs',    value: todayMetric.carbs_g,            unit: 'g',    icon: Wheat,    accent: 'text-amber-400'  },
                  { label: 'Fats',     value: todayMetric.fats_g,             unit: 'g',    icon: Droplets, accent: 'text-cyan-400'   },
                ].map(({ label, value, unit, icon: Icon, accent }) => (
                  <div key={label} className="flex flex-col items-center gap-1">
                    <Icon className={cn('h-4 w-4', accent)} />
                    <span className="text-base font-bold text-zinc-100">
                      {value != null ? Math.round(value) : '—'}
                    </span>
                    <span className="text-[10px] text-zinc-500">{label}</span>
                    <span className="text-[10px] text-zinc-600">{unit}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <p className="text-sm text-zinc-600">No nutrition logged yet today</p>
                <Link href="/client/metrics" className="text-xs text-indigo-400 hover:text-indigo-300">
                  Log now →
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* ── Check-in card ────────────────────────────────────────────── */}
        <div className="mt-3">
          {checkinSubmittedThisWeek ? (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-800/40 bg-emerald-950/30 px-5 py-4">
              <CalendarCheck className="h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <p className="text-sm font-medium text-emerald-300">Check-in submitted this week</p>
                <p className="text-xs text-emerald-700">
                  Next check-in due {formatDate(nextCheckinDate)}
                </p>
              </div>
              <Link href="/client/checkins" className="ml-auto text-xs text-emerald-500 hover:text-emerald-400">
                View →
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-amber-800/40 bg-amber-950/20 px-5 py-4">
              <ClipboardCheck className="h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <p className="text-sm font-medium text-amber-300">Check-in due this week</p>
                <p className="text-xs text-amber-700">
                  Week of {formatDate(weekStart)}
                </p>
              </div>
              <Link
                href="/client/checkins/new"
                className="ml-auto flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
              >
                Submit <ChevronRight className="h-3 w-3" />
              </Link>
            </div>
          )}
        </div>

        {/* ── Quick links ──────────────────────────────────────────────── */}
        <div className="mt-6 grid grid-cols-3 gap-2">
          {[
            { href: '/client/metrics',  label: 'Log Metrics', icon: Scale        },
            { href: '/client/progress', label: 'Progress',    icon: TrendingUp   },
            { href: '/client/checkins', label: 'Check-ins',   icon: ClipboardCheck },
          ].map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex flex-col items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 py-4 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
            >
              <Icon className="h-5 w-5" />
              {label}
            </Link>
          ))}
        </div>

      </div>
    </main>
  )
}
