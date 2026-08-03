// =============================================================================
// Workout Tracker  —  /client/workouts/tracker
// Server Component: shows today's assigned workout from the active program.
// Client can review the exercise list, then press "Start" to open the logger.
// =============================================================================

import { redirect }     from 'next/navigation'
import Link             from 'next/link'
import { createClient } from '@/lib/supabase/server'
import {
  Dumbbell, Play, Calendar,
  CheckCircle2, Clock, List,
} from 'lucide-react'
import type { ProgramSnapshot } from '@/types'
import { DeleteSessionButton } from '@/components/client/workout/delete-session-button'

export const dynamic = 'force-dynamic'

function isoToday(): string {
  // Use local calendar date, not UTC, so clients in any timezone see the
  // correct day instead of yesterday/tomorrow depending on their offset.
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Given an assigned program's start_date and the total number of weeks,
 * return the 1-based { weekNumber, dayNumber } for today.
 * Returns null if the program hasn't started or has ended.
 */
function resolveProgramDay(
  startDateIso: string,
  totalWeeks: number,
): { weekNumber: number; dayNumber: number } | null {
  const start   = new Date(startDateIso)
  const today   = new Date(isoToday())
  // Zero out time to get clean day diff
  start.setHours(0, 0, 0, 0)
  today.setHours(0, 0, 0, 0)
  const daysElapsed = Math.floor((today.getTime() - start.getTime()) / 86_400_000)
  if (daysElapsed < 0) return null                          // program hasn't started
  if (daysElapsed >= totalWeeks * 7) return null            // program has ended
  const weekNumber = Math.floor(daysElapsed / 7) + 1        // 1-based
  const dayNumber  = (daysElapsed % 7) + 1                  // 1-based
  return { weekNumber, dayNumber }
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function WorkoutTrackerPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/client/workouts/tracker')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()
  if (profile?.role !== 'client') redirect('/coach/dashboard')

  const { data: client } = await supabase
    .from('clients')
    .select('id, coach_id')
    .eq('profile_id', user.id)
    .single()
  if (!client) redirect('/login')

  // Active assigned program
  const { data: activeProgram } = await supabase
    .from('assigned_programs')
    .select('id, program_snapshot, current_week, current_day, start_date')
    .eq('client_id', client.id)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  // Recent completed workouts (last 5) — select program_day_id so we can
  // identify which row corresponds to today's workout
  const { data: recentWorkouts } = await supabase
    .from('workout_sessions')
    .select('id, name, completed_at, duration_seconds, total_volume_kg, program_day_id')
    .eq('client_id', client.id)
    .not('completed_at', 'is', null)
    .order('completed_at', { ascending: false })
    .limit(5)

  // Resolve today's workout from the program snapshot
  let todayWorkout: {
    templateId:    string | null
    name:          string
    exercises:     Array<{
      name:        string
      sets:        number
      reps:        string | null
      weight_note: string | null
      rest_seconds: number | null
      notes:       string | null
    }>
    estimatedMin:  number | null
    programDayId:  string | null
    assignedProgramId: string
  } | null = null

  if (activeProgram) {
    const snap      = activeProgram.program_snapshot as unknown as ProgramSnapshot
    const totalWeeks = snap.duration_weeks ?? snap.weeks.length
    const resolved  = resolveProgramDay(activeProgram.start_date, totalWeeks)
    if (resolved) {
      const week = snap.weeks.find(w => w.week_number === resolved.weekNumber)
      const day  = week?.days.find(d => d.day_number  === resolved.dayNumber)
      if (day && !day.is_rest_day && day.template) {
        todayWorkout = {
          templateId:        day.template.id,
          name:              day.template.name,
          estimatedMin:      day.template.estimated_duration_minutes ?? null,
          programDayId:      day.id,
          assignedProgramId: activeProgram.id,
          exercises: day.template.exercises.map(e => ({
            name:        e.exercise_name,
            sets:        e.sets,
            reps:        e.reps ?? null,
            weight_note: e.weight_note ?? null,
            rest_seconds: e.rest_seconds ?? null,
            notes:       e.notes ?? null,
          })),
        }
      }
    }
  }

  const isRestDay = activeProgram && !todayWorkout

  // Check whether the client already completed today's programmed workout.
  // Uses a 24-hour rolling window so users in any timezone see the correct
  // state regardless of UTC offset.
  let completedTodaySessionId: string | null = null
  if (todayWorkout?.programDayId) {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { data: done } = await supabase
      .from('workout_sessions')
      .select('id')
      .eq('client_id', client.id)
      .eq('program_day_id', todayWorkout.programDayId)
      .not('completed_at', 'is', null)
      .gte('completed_at', cutoff)
      .limit(1)
      .maybeSingle()
    completedTodaySessionId = done?.id ?? null
  }

  return (
    <main className="min-h-screen bg-zinc-950 pb-24 text-zinc-100">
      <div className="mx-auto max-w-lg px-4 pt-8">

        {/* ── Header ────────────────────────────────────────────────────── */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight">Today's Workout</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {new Date().toLocaleDateString('en-US', {
              weekday: 'long', month: 'long', day: 'numeric',
            })}
          </p>
        </div>

        {/* ── Today's workout card ─────────────────────────────────────── */}
        {todayWorkout ? (
          <div className="mb-6 overflow-hidden rounded-2xl border border-indigo-500/30 bg-indigo-950/20">
            {/* Top bar */}
            <div className="flex items-center gap-3 border-b border-indigo-500/20 px-5 py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600/20">
                <Dumbbell className="h-5 w-5 text-indigo-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate text-base font-semibold text-zinc-100">{todayWorkout.name}</p>
                <div className="flex items-center gap-3 text-xs text-zinc-500">
                  <span>{todayWorkout.exercises.length} exercise{todayWorkout.exercises.length !== 1 ? 's' : ''}</span>
                  {todayWorkout.estimatedMin && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      ~{todayWorkout.estimatedMin} min
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Exercise list preview */}
            <div className="divide-y divide-indigo-500/10">
              {todayWorkout.exercises.map((ex, i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-[10px] font-bold text-zinc-500">
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-200">{ex.name}</p>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-600">
                      <span>{ex.sets} sets{ex.reps ? ` × ${ex.reps}` : ''}</span>
                      {ex.weight_note && <span>{ex.weight_note}</span>}
                      {ex.rest_seconds && <span>{ex.rest_seconds}s rest</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Start button — shows completed state if already done today */}
            <div className="px-5 py-4 space-y-2">
              {completedTodaySessionId ? (
                <>
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-700/40 bg-emerald-950/20 py-3 text-sm font-semibold text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> Workout completed today!
                  </div>
                  <Link
                    href={`/client/workouts/log?assignedProgramId=${todayWorkout.assignedProgramId}${todayWorkout.programDayId ? `&programDayId=${todayWorkout.programDayId}` : ''}&templateName=${encodeURIComponent(todayWorkout.name)}`}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 py-3 text-sm font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                  >
                    <Play className="h-4 w-4" /> Start again
                  </Link>
                </>
              ) : (
                <Link
                  href={`/client/workouts/log?assignedProgramId=${todayWorkout.assignedProgramId}${todayWorkout.programDayId ? `&programDayId=${todayWorkout.programDayId}` : ''}&templateName=${encodeURIComponent(todayWorkout.name)}`}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 active:bg-indigo-700"
                >
                  <Play className="h-4 w-4" /> Start Workout
                </Link>
              )}
            </div>
          </div>
        ) : isRestDay ? (
          <div className="mb-6 flex flex-col items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 px-5 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-800">
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
            </div>
            <p className="text-base font-semibold text-zinc-200">Rest day</p>
            <p className="text-sm text-zinc-600">Today is a scheduled rest day. Recover well!</p>
            <Link
              href="/client/workouts/log"
              className="mt-2 text-xs text-indigo-400 hover:text-indigo-300"
            >
              Log a free workout anyway →
            </Link>
          </div>
        ) : (
          <div className="mb-6 flex flex-col items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 px-5 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-800">
              <Calendar className="h-6 w-6 text-zinc-500" />
            </div>
            <p className="text-base font-semibold text-zinc-200">No program assigned</p>
            <p className="text-sm text-zinc-600">Your coach hasn't assigned a program yet.</p>
            <Link
              href="/client/workouts/log"
              className="mt-2 text-xs text-indigo-400 hover:text-indigo-300"
            >
              Log a free workout →
            </Link>
          </div>
        )}

        {/* ── Recent workouts ────────────────────────────────────────── */}
        {(recentWorkouts ?? []).length > 0 && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40">
            <div className="flex items-center gap-2 border-b border-zinc-800 px-5 py-4">
              <List className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-200">Recent sessions</h2>
            </div>
            <div className="divide-y divide-zinc-800/60">
              {(recentWorkouts ?? []).map(w => (
                <div key={w.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-medium text-zinc-200">{w.name}</p>
                      {w.program_day_id && w.program_day_id === todayWorkout?.programDayId && completedTodaySessionId === w.id && (
                        <span className="shrink-0 rounded-full bg-emerald-900/40 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-400">
                          Today
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-600">
                      {w.completed_at
                        ? new Date(w.completed_at).toLocaleDateString('en-US', {
                            weekday: 'short', month: 'short', day: 'numeric',
                          })
                        : '—'}
                      {w.duration_seconds
                        ? ` · ${Math.round(w.duration_seconds / 60)} min`
                        : ''}
                      {w.total_volume_kg
                        ? ` · ${w.total_volume_kg} kg vol`
                        : ''}
                    </p>
                  </div>
                  <DeleteSessionButton sessionId={w.id} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
