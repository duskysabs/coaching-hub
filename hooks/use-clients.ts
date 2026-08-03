'use client'

// =============================================================================
// Client & Attention Flags Hooks
// =============================================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import type { ClientSummary } from '@/types'

// ---------------------------------------------------------------------------
// Attention flag row shape — matches get_attention_flags_for_coach() output
// ---------------------------------------------------------------------------

export interface AttentionFlagRow {
  client_id:            string
  profile_id:           string
  full_name:            string | null
  avatar_url:           string | null
  email:                string
  compliance_score:     number
  flag_no_weight:       boolean
  flag_no_workout:      boolean
  flag_missed_checkin:  boolean
  flag_low_sleep:       boolean
  flag_low_compliance:  boolean
  total_flags:          number
  last_weight_date:     string | null
  last_workout_at:      string | null
  last_checkin_week:    string | null
  avg_sleep_7d:         number | null
  days_since_weight:    number | null
  days_since_workout:   number | null
}

// ---------------------------------------------------------------------------
// useAttentionFlags
// Calls the SECURITY DEFINER function via Supabase RPC.
// Refreshes every 5 minutes; can be manually invalidated after mutations.
// ---------------------------------------------------------------------------

export function useAttentionFlags() {
  const supabase = createClient()

  return useQuery<AttentionFlagRow[]>({
    queryKey: ['attention-flags'],
    queryFn:  async () => {
      const { data, error } = await supabase.rpc('get_attention_flags_for_coach')
      if (error) throw new Error(error.message)
      return (data ?? []) as AttentionFlagRow[]
    },
    staleTime: 1000 * 60 * 5,
    gcTime:    1000 * 60 * 30,
  })
}

// ---------------------------------------------------------------------------
// DashboardStats shape — matches get_coach_dashboard_stats() output
// ---------------------------------------------------------------------------

export interface DashboardStats {
  total_active_clients:   number
  clients_need_attention: number
  pending_checkins:       number
  active_programs:        number
}

export function useDashboardStats() {
  const supabase = createClient()

  return useQuery<DashboardStats>({
    queryKey: ['dashboard-stats'],
    queryFn:  async () => {
      const { data, error } = await supabase.rpc('get_coach_dashboard_stats')
      if (error) throw new Error(error.message)
      // RPC returns an array of one row
      const row = Array.isArray(data) ? data[0] : data
      return {
        total_active_clients:   Number(row?.total_active_clients   ?? 0),
        clients_need_attention: Number(row?.clients_need_attention ?? 0),
        pending_checkins:       Number(row?.pending_checkins        ?? 0),
        active_programs:        Number(row?.active_programs         ?? 0),
      }
    },
    staleTime: 1000 * 60 * 5,
  })
}

// ---------------------------------------------------------------------------
// useClientRoster
// Full list of active clients for the authenticated coach.
// Used on /coach/clients listing page.
// ---------------------------------------------------------------------------

export function useClientRoster() {
  const supabase = createClient()

  return useQuery({
    queryKey: ['client-roster'],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('clients')
        .select(`
          id,
          status,
          goal,
          compliance_score,
          compliance_streak_days,
          current_weight_kg,
          created_at,
          profiles!clients_profile_id_fkey (
            id, full_name, email, avatar_url
          )
        `)
        .eq('status', 'active')
        .order('created_at', { ascending: false })

      if (error) throw new Error(error.message)
      return data ?? []
    },
    staleTime: 1000 * 60 * 2,
  })
}

// ---------------------------------------------------------------------------
// usePrograms
// Coach's program library — used in the palette and listing pages.
// ---------------------------------------------------------------------------

export function usePrograms() {
  const supabase = createClient()

  return useQuery({
    queryKey: ['programs'],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('programs')
        .select('id, name, description, duration_weeks, is_archived, created_at')
        .eq('is_archived', false)
        .order('created_at', { ascending: false })

      if (error) throw new Error(error.message)
      return data ?? []
    },
    staleTime: 1000 * 60 * 5,
  })
}

// ---------------------------------------------------------------------------
// useProgramBuilder
// Fetches a single program with full week/day/template tree for the builder.
// ---------------------------------------------------------------------------

export function useProgramBuilder(programId: string | null | undefined) {
  const supabase = createClient()

  return useQuery({
    queryKey: ['program-builder', programId],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('programs')
        .select(`
          id, name, description, duration_weeks, is_archived,
          program_weeks (
            id, week_number, name, notes,
            program_days (
              id, day_number, name, is_rest_day, notes, template_id,
              workout_templates (
                id, name, estimated_duration_minutes,
                template_exercises ( id )
              )
            )
          )
        `)
        .eq('id', programId!)
        .single()

      if (error) throw new Error(error.message)
      return data
    },
    enabled:   !!programId,
    staleTime: 1000 * 30,  // refresh fairly often in the builder
  })
}

// ---------------------------------------------------------------------------
// useWorkoutTemplates
// All non-archived templates — used in the program builder palette.
// ---------------------------------------------------------------------------

export function useWorkoutTemplates() {
  const supabase = createClient()

  return useQuery({
    queryKey: ['workout-templates'],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('workout_templates')
        .select(`
          id, name, description, estimated_duration_minutes,
          template_exercises ( id )
        `)
        .eq('is_archived', false)
        .order('name')

      if (error) throw new Error(error.message)
      return (data ?? []).map(t => ({
        ...t,
        exercise_count: (t.template_exercises as { id: string }[]).length,
      }))
    },
    staleTime: 1000 * 60 * 5,
  })
}

// ---------------------------------------------------------------------------
// useUpdateProgramDay mutation
// Optimistically updates the local cache; rolls back on error.
// ---------------------------------------------------------------------------

export function useUpdateProgramDay(programId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: {
      program_week_id: string
      day_number:      number
      template_id:     string | null
      template_name?:  string | null
    }) => {
      const { updateProgramDay } = await import('@/actions/program.actions')
      const result = await updateProgramDay({
        program_week_id: payload.program_week_id,
        day_number:      payload.day_number,
        template_id:     payload.template_id,
        is_rest_day:     payload.template_id === null,
      })
      if (result.error) throw new Error(result.error)
      return result.data
    },
    onMutate: async (payload) => {
      // Cancel any in-flight queries
      await queryClient.cancelQueries({ queryKey: ['program-builder', programId] })

      // Snapshot for rollback
      const previous = queryClient.getQueryData(['program-builder', programId])

      // Optimistic update
      queryClient.setQueryData(['program-builder', programId], (old: any) => {
        if (!old) return old
        return {
          ...old,
          program_weeks: old.program_weeks.map((week: any) => {
            if (week.id !== payload.program_week_id) return week
            return {
              ...week,
              program_days: week.program_days.map((day: any) => {
                if (day.day_number !== payload.day_number) return day
                return {
                  ...day,
                  template_id: payload.template_id,
                  is_rest_day: payload.template_id === null,
                  workout_templates: payload.template_id
                    ? { id: payload.template_id, name: payload.template_name ?? '…' }
                    : null,
                }
              }),
            }
          }),
        }
      })

      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['program-builder', programId], context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['program-builder', programId] })
    },
  })
}
