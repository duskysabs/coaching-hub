'use client'

// =============================================================================
// Daily Metrics Hooks
// Provides TanStack Query hooks for fetching, upserting, and subscribing to
// the client's daily_metrics rows.
// =============================================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import type { DailyMetric } from '@/types/database.types'
import type { UpsertDailyMetricFormValues } from '@/schemas/metrics.schema'

// ---------------------------------------------------------------------------
// useDailyMetric
// Returns the single daily_metrics row for a specific date.
// Primarily used on the daily logging form to pre-populate existing data.
// ---------------------------------------------------------------------------

export function useDailyMetric(date: string | null | undefined) {
  const supabase = createClient()

  return useQuery<DailyMetric | null>({
    queryKey: ['daily-metric', date],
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
        .from('daily_metrics')
        .select('*')
        .eq('client_id', client.id)
        .eq('date', date!)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data
    },
    enabled:   !!date,
    staleTime: 1000 * 60 * 5,
  })
}

// ---------------------------------------------------------------------------
// useDailyMetricsRange
// Returns all rows within [startDate, endDate] inclusive — used by the
// weight / step / calorie charts on the progress page.
// ---------------------------------------------------------------------------

export function useDailyMetricsRange(startDate: string, endDate: string) {
  const supabase = createClient()

  return useQuery<DailyMetric[]>({
    queryKey: ['daily-metrics-range', startDate, endDate],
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
        .from('daily_metrics')
        .select('*')
        .eq('client_id', client.id)
        .gte('date', startDate)
        .lte('date', endDate)
        .order('date', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
    enabled:   !!startDate && !!endDate,
    staleTime: 1000 * 60 * 5,
    gcTime:    1000 * 60 * 60,
  })
}

// ---------------------------------------------------------------------------
// useUpsertDailyMetric
// Mutation that calls the upsertDailyMetric server action and then invalidates
// the relevant query keys.
// ---------------------------------------------------------------------------

export function useUpsertDailyMetric() {
  const queryClient = useQueryClient()

  return useMutation<{ success: boolean }, Error, UpsertDailyMetricFormValues>({
    mutationFn: async (values) => {
      const { upsertDailyMetric } = await import('@/actions/metrics.actions')
      const result = await upsertDailyMetric(values)
      if (result.error) throw new Error(result.error)
      return { success: true }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['daily-metric', variables.date] })
      queryClient.invalidateQueries({ queryKey: ['daily-metrics-range'] })
      queryClient.invalidateQueries({ queryKey: ['weekly-checkins'] })
    },
  })
}

// ---------------------------------------------------------------------------
// useWeeklyCheckins
// Paginated checkin history — for the client's check-in history screen.
// ---------------------------------------------------------------------------

export function useWeeklyCheckins(pageSize = 12) {
  const supabase = createClient()

  return useQuery({
    queryKey: ['weekly-checkins', pageSize],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('weekly_checkins')
        .select('*')
        .order('week_start_date', { ascending: false })
        .limit(pageSize)

      if (error) throw new Error(error.message)
      return data ?? []
    },
    staleTime: 1000 * 60 * 5,
  })
}
