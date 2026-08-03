'use client'

// =============================================================================
// Progress & Analytics Query Hooks
// Covers: daily metrics (ranged), progress photos, and check-in data
// consumed by the charts, photo viewer, and check-in summary components.
// =============================================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createClient }  from '@/lib/supabase/client'
import type { DailyMetric, ProgressPhoto, WeeklyCheckin, PhotoSlot } from '@/types'

// ---------------------------------------------------------------------------
// Daily metrics — full history for a client (filtered client-side by range)
// ---------------------------------------------------------------------------

export function useAllDailyMetrics() {
  const supabase = createClient()

  return useQuery<DailyMetric[]>({
    queryKey: ['daily-metrics', 'all'],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('daily_metrics')
        .select('*')
        .order('date', { ascending: true })

      if (error) throw new Error(error.message)
      return (data ?? []) as DailyMetric[]
    },
    staleTime: 1000 * 60 * 5,
    gcTime:    1000 * 60 * 30,
  })
}

// ---------------------------------------------------------------------------
// Daily metrics — specific date range (server-filtered for large histories)
// ---------------------------------------------------------------------------

export function useDailyMetricsRange(startDate: string, endDate: string) {
  const supabase = createClient()

  return useQuery<DailyMetric[]>({
    queryKey: ['daily-metrics', 'range', startDate, endDate],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('daily_metrics')
        .select('*')
        .gte('date', startDate)
        .lte('date', endDate)
        .order('date', { ascending: true })

      if (error) throw new Error(error.message)
      return (data ?? []) as DailyMetric[]
    },
    staleTime: 1000 * 60 * 2,
    enabled:   !!startDate && !!endDate,
  })
}

// ---------------------------------------------------------------------------
// Progress photos — all photos for the authenticated client
// ---------------------------------------------------------------------------

export function useProgressPhotos() {
  const supabase = createClient()

  return useQuery<ProgressPhoto[]>({
    queryKey: ['progress-photos'],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('progress_photos')
        .select('*')
        .order('date', { ascending: false })

      if (error) throw new Error(error.message)
      return (data ?? []) as ProgressPhoto[]
    },
    staleTime: 1000 * 60 * 10,
  })
}

// ---------------------------------------------------------------------------
// Signed URL hook — generates a temporary URL for a single storage_path
// Refreshes automatically when the path changes.
// ---------------------------------------------------------------------------

export function usePhotoSignedUrl(
  storagePath: string | null | undefined,
  bucket:      string = 'progress-photos',
) {
  const supabase = createClient()

  return useQuery<string | null>({
    queryKey: ['photo-signed-url', bucket, storagePath],
    queryFn:  async () => {
      if (!storagePath) return null
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(storagePath, 60 * 60 * 24)  // 24-hour expiry

      if (error) throw new Error(error.message)
      return data.signedUrl
    },
    enabled:   !!storagePath,
    staleTime: 1000 * 60 * 60 * 23,  // re-sign just before expiry
    gcTime:    1000 * 60 * 60 * 24,
  })
}

// ---------------------------------------------------------------------------
// Batch signed URLs — used in the comparison viewer to load both sides
// ---------------------------------------------------------------------------

export function useBatchSignedUrls(
  paths: (string | null | undefined)[],
  bucket: string = 'progress-photos',
) {
  const supabase = createClient()
  const validPaths = paths.filter((p): p is string => !!p)

  return useQuery<Record<string, string>>({
    queryKey: ['photo-signed-urls-batch', bucket, ...validPaths],
    queryFn:  async () => {
      if (validPaths.length === 0) return {}

      const results = await Promise.all(
        validPaths.map(p =>
          supabase.storage
            .from(bucket)
            .createSignedUrl(p, 60 * 60 * 24),
        ),
      )

      return Object.fromEntries(
        validPaths.map((p, i) => [p, results[i].data?.signedUrl ?? '']),
      )
    },
    enabled:   validPaths.length > 0,
    staleTime: 1000 * 60 * 60 * 23,
  })
}

// ---------------------------------------------------------------------------
// Dates that have photos — used to populate the comparison date pickers
// ---------------------------------------------------------------------------

export function usePhotoDatesBySlot(slot: PhotoSlot) {
  const supabase = createClient()

  return useQuery<string[]>({
    queryKey: ['photo-dates', slot],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('progress_photos')
        .select('date')
        .eq('slot', slot)
        .order('date', { ascending: false })

      if (error) throw new Error(error.message)
      return (data ?? []).map(r => r.date)
    },
    staleTime: 1000 * 60 * 5,
  })
}

// ---------------------------------------------------------------------------
// Upload mutation — calls Supabase Storage then saves metadata via server action
// ---------------------------------------------------------------------------

interface UploadPhotoParams {
  file:      File
  date:      string      // YYYY-MM-DD
  slot:      PhotoSlot
  profileId: string      // auth.uid() — used as Storage path prefix
  clientId:  string      // clients.id — saved to progress_photos.client_id
}

export function useUploadProgressPhoto() {
  const supabase     = createClient()
  const queryClient  = useQueryClient()

  return useMutation<ProgressPhoto, Error, UploadPhotoParams>({
    mutationFn: async ({ file, date, slot, profileId, clientId }) => {
      // ── 1. Determine path ───────────────────────────────────────────────
      const ext        = file.name.split('.').pop() ?? 'jpg'
      const storagePath = `${profileId}/${date}/${slot}.${ext}`
      const bucket     = 'progress-photos'

      // ── 2. Upload to Supabase Storage ───────────────────────────────────
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(storagePath, file, {
          cacheControl:  '3600',
          upsert:        true,      // overwrite same slot for the same date
          contentType:   file.type,
        })

      if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`)

      // ── 3. Save metadata via server action ──────────────────────────────
      const { saveProgressPhoto } = await import('@/actions/photos.actions')
      const result = await saveProgressPhoto({ date, slot, storagePath, bucket, clientId })
      if (result.error) throw new Error(result.error)

      return result.data!
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['progress-photos'] })
      queryClient.invalidateQueries({ queryKey: ['photo-dates'] })
    },
  })
}

// ---------------------------------------------------------------------------
// Delete photo mutation
// ---------------------------------------------------------------------------

export function useDeleteProgressPhoto() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, { photoId: string; storagePath: string; bucket?: string }>({
    mutationFn: async ({ photoId, storagePath, bucket = 'progress-photos' }) => {
      const { deleteProgressPhoto } = await import('@/actions/photos.actions')
      const result = await deleteProgressPhoto({ photoId, storagePath, bucket })
      if (result.error) throw new Error(result.error)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['progress-photos'] })
      queryClient.invalidateQueries({ queryKey: ['photo-dates'] })
    },
  })
}

// ---------------------------------------------------------------------------
// Weekly check-ins — client history list
// ---------------------------------------------------------------------------

export function useWeeklyCheckins(pageSize: number = 12) {
  const supabase = createClient()

  return useQuery<WeeklyCheckin[]>({
    queryKey: ['weekly-checkins', pageSize],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('weekly_checkins')
        .select('*')
        .order('week_start_date', { ascending: false })
        .limit(pageSize)

      if (error) throw new Error(error.message)
      return (data ?? []) as WeeklyCheckin[]
    },
    staleTime: 1000 * 60 * 5,
  })
}

// ---------------------------------------------------------------------------
// Metrics for a specific week + previous week (used by checkin summary engine)
// ---------------------------------------------------------------------------

export function useWeekPairMetrics(weekStart: string) {
  const supabase = createClient()

  // Current week end
  const weekEnd = new Date(`${weekStart}T12:00:00Z`)
  weekEnd.setDate(weekEnd.getDate() + 6)
  const weekEndStr = weekEnd.toISOString().split('T')[0]

  // Previous week
  const prevStart = new Date(`${weekStart}T12:00:00Z`)
  prevStart.setDate(prevStart.getDate() - 7)
  const prevStartStr = prevStart.toISOString().split('T')[0]
  const prevEnd   = new Date(prevStart)
  prevEnd.setDate(prevEnd.getDate() + 6)
  const prevEndStr = prevEnd.toISOString().split('T')[0]

  return useQuery({
    queryKey: ['week-pair-metrics', weekStart],
    queryFn:  async () => {
      const [{ data: curr }, { data: prev }] = await Promise.all([
        supabase
          .from('daily_metrics')
          .select('*')
          .gte('date', weekStart)
          .lte('date', weekEndStr)
          .order('date'),
        supabase
          .from('daily_metrics')
          .select('*')
          .gte('date', prevStartStr)
          .lte('date', prevEndStr)
          .order('date'),
      ])

      return {
        currentWeekMetrics: (curr ?? []) as DailyMetric[],
        prevWeekMetrics:    (prev ?? []) as DailyMetric[],
      }
    },
    staleTime: 1000 * 60 * 5,
  })
}

// ---------------------------------------------------------------------------
// Workout count for a specific week (used for compliance calculation)
// ---------------------------------------------------------------------------

export function useWeekWorkoutCount(weekStart: string, weekEnd: string) {
  const supabase = createClient()

  return useQuery<number>({
    queryKey: ['week-workout-count', weekStart, weekEnd],
    queryFn:  async () => {
      const { count, error } = await supabase
        .from('workout_sessions')
        .select('id', { count: 'exact', head: true })
        .not('completed_at', 'is', null)
        .gte('completed_at', `${weekStart}T00:00:00Z`)
        .lte('completed_at', `${weekEnd}T23:59:59Z`)

      if (error) throw new Error(error.message)
      return count ?? 0
    },
    staleTime: 1000 * 60 * 5,
  })
}
