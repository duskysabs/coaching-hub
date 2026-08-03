'use client'

// =============================================================================
// Personal Records Hooks
// Used for real-time client-side PR detection during a workout and for the
// PR display on the client's profile/progress screens.
// =============================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import type { PersonalRecord } from '@/types/database.types'

// ---------------------------------------------------------------------------
// usePersonalRecordsForExercise
// Fetch all PR rows for a single exercise for the authenticated client.
// RLS guarantees only the current client's PRs are returned — no client-id
// filter is needed in the query itself.
// ---------------------------------------------------------------------------

export function usePersonalRecordsForExercise(exerciseId: string | null | undefined) {
  const supabase = createClient()

  return useQuery<PersonalRecord[]>({
    queryKey: ['personal-records', exerciseId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('personal_records')
        .select('*')
        .eq('exercise_id', exerciseId!)
        .order('record_type')

      if (error) throw new Error(error.message)
      return data ?? []
    },
    enabled:   !!exerciseId,
    staleTime: 1000 * 60 * 10,   // PRs change rarely mid-session
    gcTime:    1000 * 60 * 60,
  })
}

// ---------------------------------------------------------------------------
// useAllPersonalRecords
// Bulk-fetch every PR for the client — used on the profile/progress page and
// optionally pre-loaded before a workout so per-exercise lookups hit the cache.
// ---------------------------------------------------------------------------

export function useAllPersonalRecords() {
  const supabase = createClient()

  return useQuery<PersonalRecord[]>({
    queryKey: ['personal-records', 'all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('personal_records')
        .select(`
          *,
          exercises ( id, name, muscle_groups )
        `)
        .order('achieved_at', { ascending: false })

      if (error) throw new Error(error.message)
      return data ?? []
    },
    staleTime: 1000 * 60 * 10,
    gcTime:    1000 * 60 * 60,
  })
}

// ---------------------------------------------------------------------------
// useInvalidatePersonalRecords
// Call after a workout is saved so the PR cache refreshes on next read.
// ---------------------------------------------------------------------------

export function useInvalidatePersonalRecords() {
  const queryClient = useQueryClient()

  return () => {
    queryClient.invalidateQueries({ queryKey: ['personal-records'] })
  }
}
