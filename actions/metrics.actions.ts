'use server'

// =============================================================================
// Metrics & Check-in Server Actions
// =============================================================================

import { revalidatePath } from 'next/cache'
import { ZodError }       from 'zod'

import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  upsertDailyMetricSchema,
  submitCheckinSchema,
  coachCheckinResponseSchema,
  type UpsertDailyMetricFormValues,
  type SubmitCheckinFormValues,
  type CoachCheckinResponseFormValues,
} from '@/schemas/metrics.schema'
import type { ActionResult } from '@/types'

// ---------------------------------------------------------------------------
// upsertDailyMetric
// Creates or updates a client's daily_metrics row for the given date.
// Uses INSERT ... ON CONFLICT DO UPDATE via Supabase's upsert helper.
// ---------------------------------------------------------------------------

export async function upsertDailyMetric(
  input: UpsertDailyMetricFormValues,
): Promise<ActionResult<{ id: string }>> {
  try {
    const validated = upsertDailyMetricSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: client, error: clientError } = await supabase
      .from('clients')
      .select('id')
      .eq('profile_id', user.id)
      .single()

    if (clientError || !client) return { data: null, error: 'Client profile not found.' }

    const { data, error } = await supabase
      .from('daily_metrics')
      .upsert(
        {
          client_id:         client.id,
          date:              validated.date,
          weight_kg:         validated.weight_kg         ?? null,
          calories_consumed: validated.calories_consumed ?? null,
          protein_g:         validated.protein_g         ?? null,
          carbs_g:           validated.carbs_g           ?? null,
          fats_g:            validated.fats_g            ?? null,
          steps:             validated.steps             ?? null,
          sleep_hours:       validated.sleep_hours       ?? null,
          sleep_quality:     validated.sleep_quality     ?? null,
          mood:              validated.mood              ?? null,
          notes:             validated.notes             ?? null,
        },
        { onConflict: 'client_id,date' },
      )
      .select('id')
      .single()

    if (error) return { data: null, error: error.message }

    // Refresh the client's current_weight_kg cache when weight is provided
    if (validated.weight_kg) {
      await supabase
        .from('clients')
        .update({ current_weight_kg: validated.weight_kg })
        .eq('id', client.id)
    }

    revalidatePath('/client/metrics')
    revalidatePath('/client/dashboard')
    revalidatePath('/client/progress')

    return { data: { id: data.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) {
      return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    }
    console.error('[upsertDailyMetric]', err)
    return { data: null, error: 'An unexpected error occurred.' }
  }
}

// ---------------------------------------------------------------------------
// submitWeeklyCheckin
// Client submits their weekly check-in form.  Average metrics for the week
// are calculated from daily_metrics and written onto the checkin row.
// ---------------------------------------------------------------------------

export async function submitWeeklyCheckin(
  input: SubmitCheckinFormValues,
): Promise<ActionResult<{ id: string }>> {
  try {
    const validated = submitCheckinSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: client } = await supabase
      .from('clients')
      .select('id')
      .eq('profile_id', user.id)
      .single()

    if (!client) return { data: null, error: 'Client profile not found.' }

    // Calculate week end date (6 days after week_start_date)
    const weekStart = new Date(validated.week_start_date)
    const weekEnd   = new Date(weekStart)
    weekEnd.setDate(weekEnd.getDate() + 6)
    const weekEndStr = weekEnd.toISOString().split('T')[0]

    // Aggregate daily metrics for the week
    const { data: weekMetrics } = await supabase
      .from('daily_metrics')
      .select('weight_kg, calories_consumed, steps, sleep_hours')
      .eq('client_id', client.id)
      .gte('date', validated.week_start_date)
      .lte('date', weekEndStr)

    const avg = (arr: (number | null)[]): number | null => {
      const valid = arr.filter((v): v is number => v !== null)
      return valid.length > 0 ? Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10 : null
    }

    const avgWeightKg   = avg((weekMetrics ?? []).map(m => m.weight_kg))
    const avgCalories   = avg((weekMetrics ?? []).map(m => m.calories_consumed))
    const avgSteps      = avg((weekMetrics ?? []).map(m => m.steps))
    const avgSleepHours = avg((weekMetrics ?? []).map(m => m.sleep_hours))

    // Count completed workouts in the week
    const { count: workoutCount } = await supabase
      .from('workout_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', client.id)
      .not('completed_at', 'is', null)
      .gte('started_at', `${validated.week_start_date}T00:00:00.000Z`)
      .lte('started_at', `${weekEndStr}T23:59:59.999Z`)

    const { data, error } = await supabase
      .from('weekly_checkins')
      .upsert(
        {
          client_id:                client.id,
          week_start_date:          validated.week_start_date,
          energy_level:             validated.energy_level        ?? null,
          stress_level:             validated.stress_level        ?? null,
          sleep_quality:            validated.sleep_quality       ?? null,
          adherence_nutrition:      validated.adherence_nutrition ?? null,
          adherence_training:       validated.adherence_training  ?? null,
          wins:                     validated.wins                ?? null,
          struggles:                validated.struggles           ?? null,
          questions:                validated.questions           ?? null,
          avg_weight_kg:            avgWeightKg,
          avg_calories:             avgCalories     ? Math.round(avgCalories)     : null,
          avg_steps:                avgSteps        ? Math.round(avgSteps)        : null,
          avg_sleep_hours:          avgSleepHours,
          total_workouts_completed: workoutCount ?? 0,
          status:                   'pending',
        },
        { onConflict: 'client_id,week_start_date' },
      )
      .select('id')
      .single()

    if (error) return { data: null, error: error.message }

    // Notify the assigned coach
    const { data: clientFull } = await supabase
      .from('clients')
      .select('coach_id, profiles!clients_profile_id_fkey(full_name)')
      .eq('id', client.id)
      .single()

    if (clientFull?.coach_id) {
      const admin     = createAdminClient()
      const { data: coachProfile } = await admin
        .from('profiles')
        .select('id')
        .eq('id', clientFull.coach_id)
        .single()

      if (coachProfile) {
        await admin.from('notifications').insert({
          recipient_id: coachProfile.id,
          sender_id:    user.id,
          type:         'checkin_submitted',
          title:        'ðŸ“‹ New Check-in Submitted',
          body:         `A client submitted their weekly check-in for ${validated.week_start_date}.`,
          metadata: {
            checkin_id:      data.id,
            week_start_date: validated.week_start_date,
          },
        })
      }
    }

    revalidatePath('/client/checkins')
    revalidatePath('/client/dashboard')

    return { data: { id: data.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) {
      return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    }
    console.error('[submitWeeklyCheckin]', err)
    return { data: null, error: 'An unexpected error occurred.' }
  }
}

// ---------------------------------------------------------------------------
// respondToCheckin  (coach action)
// ---------------------------------------------------------------------------

export async function respondToCheckin(
  input: CoachCheckinResponseFormValues,
): Promise<ActionResult<null>> {
  try {
    const validated = coachCheckinResponseSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: coachProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (coachProfile?.role !== 'coach') return { data: null, error: 'Forbidden.' }

    const { error } = await supabase
      .from('weekly_checkins')
      .update({
        coach_response:     validated.coach_response,
        coach_responded_at: new Date().toISOString(),
        status:             'reviewed',
      })
      .eq('id', validated.checkin_id)

    if (error) return { data: null, error: error.message }

    // Notify the client
    const admin = createAdminClient()
    const { data: checkin } = await admin
      .from('weekly_checkins')
      .select('client_id, week_start_date, clients(profile_id)')
      .eq('id', validated.checkin_id)
      .single()

    if (checkin) {
      const profileId = (checkin.clients as any)?.profile_id
      if (profileId) {
        await admin.from('notifications').insert({
          recipient_id: profileId,
          sender_id:    user.id,
          type:         'checkin_reviewed',
          title:        'âœ… Check-in Reviewed',
          body:         'Your coach responded to your weekly check-in.',
          metadata: {
            checkin_id:      validated.checkin_id,
            week_start_date: checkin.week_start_date,
          },
        })
      }
    }

    revalidatePath('/coach/check-ins')

    return { data: null, error: null }
  } catch (err) {
    if (err instanceof ZodError) {
      return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    }
    console.error('[respondToCheckin]', err)
    return { data: null, error: 'An unexpected error occurred.' }
  }
}
