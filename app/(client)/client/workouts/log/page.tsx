// =============================================================================
// /client/workouts/log  â€”  Workout Logger
// Server Component: resolves auth, client context, and available exercises,
// then renders the full interactive WorkoutLoggerClient.
// =============================================================================

import { redirect }     from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { WorkoutLoggerClient, type InitialExercise } from '@/components/client/workout/workout-logger-client'
import type { ProgramSnapshot } from '@/types'

export const metadata: Metadata = { title: 'Log Workout â€” Coaching Hub' }
export const dynamic = 'force-dynamic'

interface PageProps {
  searchParams: Promise<{
    assignedProgramId?: string
    programDayId?:      string
    templateName?:      string
  }>
}

export default async function WorkoutLogPage({ searchParams }: PageProps) {
  const params   = await searchParams
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/client/workouts/log')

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

  // Fetch all non-archived exercises from the client's coach
  const { data: exercises } = await supabase
    .from('exercises')
    .select('id, name')
    .eq('coach_id', client.coach_id)
    .eq('is_archived', false)
    .order('name')

  // When launched from the tracker, pre-populate exercises from the snapshot
  // so the logger starts with the day's template already loaded.
  let initialExercises: InitialExercise[] = []
  if (params.assignedProgramId && params.programDayId) {
    const { data: ap } = await supabase
      .from('assigned_programs')
      .select('program_snapshot')
      .eq('id', params.assignedProgramId)
      .eq('client_id', client.id)
      .single()

    if (ap) {
      const snap = ap.program_snapshot as unknown as ProgramSnapshot
      outer: for (const week of snap.weeks) {
        for (const day of week.days) {
          if (day.id === params.programDayId && day.template) {
            initialExercises = day.template.exercises.map(ex => ({
              exerciseId:  ex.exercise_id,
              name:        ex.exercise_name,
              sets:        ex.sets,
              reps:        ex.reps,
              restSeconds: ex.rest_seconds,
            }))
            break outer
          }
        }
      }
    }
  }

  return (
    <main className="min-h-screen bg-zinc-950">
      <WorkoutLoggerClient
        availableExercises={exercises ?? []}
        assignedProgramId={params.assignedProgramId ?? null}
        programDayId={params.programDayId ?? null}
        templateName={params.templateName ?? null}
        initialExercises={initialExercises}
      />
    </main>
  )
}

