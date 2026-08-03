'use client'

// =============================================================================
// Exercise History Hooks
// Fetch the previous session's performance for "Last session" reference labels
// and the full historical volume/weight trend for progress charts.
// =============================================================================

import { useQuery } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'

// ---------------------------------------------------------------------------
// Types matching get_last_exercise_session() return shape
// ---------------------------------------------------------------------------

export interface LastSessionSet {
  set_number:          number
  set_type:            string
  weight_kg:           number | null
  reps:                number | null
  rpe:                 number | null
  is_pr:               boolean
  session_id:          string
  session_name:        string
  session_started_at:  string
}

// ---------------------------------------------------------------------------
// useExerciseLastSession
// Returns all sets from the most-recent completed session containing this
// exercise for the currently authenticated client.
// Calls the get_last_exercise_session() PostgreSQL function (SECURITY DEFINER).
// ---------------------------------------------------------------------------

export function useExerciseLastSession(exerciseId: string | null | undefined) {
  const supabase = createClient()

  return useQuery<LastSessionSet[]>({
    queryKey: ['exercise-last-session', exerciseId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_last_exercise_session', {
        p_exercise_id: exerciseId!,
      })
      if (error) throw new Error(error.message)
      return (data ?? []) as LastSessionSet[]
    },
    enabled:   !!exerciseId,
    staleTime: 1000 * 60 * 5,   // 5 min — fresh enough for a workout session
    gcTime:    1000 * 60 * 30,
  })
}

// ---------------------------------------------------------------------------
// useExerciseVolumeHistory
// Returns (date, total_volume_kg) pairs for the last N sessions that
// included this exercise — used by the progress chart.
// ---------------------------------------------------------------------------

export interface ExerciseVolumePoint {
  session_started_at: string
  total_volume_kg:    number
}

export function useExerciseVolumeHistory(
  exerciseId:    string | null | undefined,
  limitSessions: number = 20,
) {
  const supabase = createClient()

  return useQuery<ExerciseVolumePoint[]>({
    queryKey: ['exercise-volume-history', exerciseId, limitSessions],
    queryFn: async () => {
      const { data: user } = await supabase.auth.getUser()
      if (!user.user) throw new Error('Not authenticated')

      // Get client_id for the current user
      const { data: client, error: clientErr } = await supabase
        .from('clients')
        .select('id')
        .eq('profile_id', user.user.id)
        .single()

      if (clientErr || !client) throw new Error('Client profile not found')

      // Aggregate volume per session
      const { data, error } = await supabase
        .from('exercise_logs')
        .select(`
          weight_kg,
          reps,
          workout_sessions!inner (
            id,
            started_at,
            client_id,
            completed_at
          )
        `)
        .eq('exercise_id', exerciseId!)
        .eq('workout_sessions.client_id', client.id)
        .not('workout_sessions.completed_at', 'is', null)
        .order('workout_sessions.started_at', { referencedTable: 'workout_sessions', ascending: false })
        .limit(limitSessions * 20)  // over-fetch then group client-side

      if (error) throw new Error(error.message)

      // Group by session and sum volume
      const sessionMap = new Map<string, { started_at: string; volume: number }>()
      for (const row of data ?? []) {
        const session = (row as any).workout_sessions
        if (!session?.id) continue
        const prev    = sessionMap.get(session.id)
        const setVol  = (row.weight_kg ?? 0) * (row.reps ?? 0)
        if (prev) {
          prev.volume += setVol
        } else {
          sessionMap.set(session.id, { started_at: session.started_at, volume: setVol })
        }
      }

      return Array.from(sessionMap.values())
        .slice(0, limitSessions)
        .reverse()
        .map(v => ({
          session_started_at: v.started_at,
          total_volume_kg:    Math.round(v.volume * 10) / 10,
        }))
    },
    enabled:   !!exerciseId,
    staleTime: 1000 * 60 * 10,
    gcTime:    1000 * 60 * 60,
  })
}

// ---------------------------------------------------------------------------
// useRecentWorkoutSessions
// Paged session history for the client's workout history list.
// ---------------------------------------------------------------------------

export function useRecentWorkoutSessions(pageSize = 20) {
  const supabase = createClient()

  return useQuery({
    queryKey: ['recent-workout-sessions', pageSize],
    queryFn: async () => {
      const { data: userRes } = await supabase.auth.getUser()
      if (!userRes.user) throw new Error('Not authenticated')

      const { data: client } = await supabase
        .from('clients')
        .select('id')
        .eq('profile_id', userRes.user.id)
        .single()

      if (!client) throw new Error('Client profile not found')

      const { data, error } = await supabase
        .from('workout_sessions')
        .select(`
          id,
          name,
          started_at,
          completed_at,
          duration_seconds,
          total_volume_kg,
          rating,
          exercise_logs ( id )
        `)
        .eq('client_id', client.id)
        .not('completed_at', 'is', null)
        .order('started_at', { ascending: false })
        .limit(pageSize)

      if (error) throw new Error(error.message)

      return (data ?? []).map(session => ({
        ...session,
        set_count: (session.exercise_logs as { id: string }[]).length,
      }))
    },
    staleTime: 1000 * 60 * 2,
  })
}
