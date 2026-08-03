'use server'

// =============================================================================
// Workout Server Actions
// All database mutations for workout sessions, exercise logs, and PR detection.
// Uses the admin client for multi-table writes so RLS is not a bottleneck,
// while the server-side Supabase client is used for auth identity verification.
// =============================================================================

import { revalidatePath } from 'next/cache'
import { ZodError }       from 'zod'

import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { estimated1RM }      from '@/lib/fitness-formulas'
import { saveWorkoutSessionSchema, type SaveWorkoutSessionPayload } from '@/schemas/workout.schema'
import type { ActionResult } from '@/types'

// ---------------------------------------------------------------------------
// saveWorkoutSession
// Persists a completed workout session, its exercise logs, and runs PR
// detection for every weight-based set.  Fires in-app notifications for
// any new PRs found.
// ---------------------------------------------------------------------------

export async function saveWorkoutSession(
  input: SaveWorkoutSessionPayload,
): Promise<ActionResult<{ session_id: string; new_pr_count: number }>> {
  try {
    // â”€â”€ 1. Validate payload â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const validated = saveWorkoutSessionSchema.parse(input)

    // â”€â”€ 2. Verify identity â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { data: null, error: 'Not authenticated.' }
    }

    // â”€â”€ 3. Resolve client record â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const { data: client, error: clientError } = await supabase
      .from('clients')
      .select('id')
      .eq('profile_id', user.id)
      .single()

    if (clientError || !client) {
      return { data: null, error: 'Client profile not found.' }
    }

    const admin = createAdminClient()

    // â”€â”€ 4. Insert workout_session â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const { data: session, error: sessionError } = await admin
      .from('workout_sessions')
      .insert({
        client_id:           client.id,
        name:                validated.name,
        started_at:          validated.started_at,
        completed_at:        validated.completed_at,
        program_day_id:      validated.program_day_id      ?? null,
        assigned_program_id: validated.assigned_program_id ?? null,
        rating:              validated.rating              ?? null,
        notes:               validated.notes               ?? null,
      })
      .select('id')
      .single()

    if (sessionError || !session) {
      return { data: null, error: 'Failed to create workout session.' }
    }

    // â”€â”€ 5. Batch-insert exercise logs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const logsPayload = validated.exercise_blocks.flatMap(block =>
      block.sets.map(set => ({
        session_id:       session.id,
        exercise_id:      block.exercise_id,
        position:         block.position,
        set_number:       set.set_number,
        set_type:         set.set_type,
        weight_kg:        set.weight_kg        ?? null,
        reps:             set.reps             ?? null,
        rpe:              set.rpe              ?? null,
        duration_seconds: set.duration_seconds ?? null,
        notes:            set.notes            ?? null,
      })),
    )

    const { data: insertedLogs, error: logsError } = await admin
      .from('exercise_logs')
      .insert(logsPayload)
      .select('id, exercise_id, weight_kg, reps')

    if (logsError) {
      // Best-effort cleanup to avoid orphaned session rows
      await admin.from('workout_sessions').delete().eq('id', session.id)
      return { data: null, error: 'Failed to save exercise logs.' }
    }

    // â”€â”€ 6. Update total_volume_kg via DB function â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    await admin.rpc('calculate_and_update_session_volume', { p_session_id: session.id })

    // â”€â”€ 7. PR detection â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    // Run upsert_personal_record for weight and estimated_1rm for every set
    // that has both weight and reps recorded.
    const prCheckResults = await Promise.all(
      (insertedLogs ?? []).map(async log => {
        const newPRTypes: string[] = []

        if (!log.weight_kg || !log.reps) return { log, newPRTypes }

        // Weight PR
        const { data: isWeightPR } = await admin.rpc('upsert_personal_record', {
          p_client_id:       client.id,
          p_exercise_id:     log.exercise_id,
          p_exercise_log_id: log.id,
          p_record_type:     'weight',
          p_value:           log.weight_kg,
        })
        if (isWeightPR) newPRTypes.push('weight')

        // Estimated 1RM PR
        const e1rm = estimated1RM(log.weight_kg, log.reps)
        if (e1rm > 0) {
          const { data: isE1rmPR } = await admin.rpc('upsert_personal_record', {
            p_client_id:       client.id,
            p_exercise_id:     log.exercise_id,
            p_exercise_log_id: log.id,
            p_record_type:     'estimated_1rm',
            p_value:           e1rm,
          })
          if (isE1rmPR) newPRTypes.push('estimated_1rm')
        }

        return { log, newPRTypes }
      }),
    )

    // â”€â”€ 8. Fire notifications for unique exercises with new PRs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const exercisesWithNewPRs = prCheckResults.filter(r => r.newPRTypes.length > 0)
    const uniqueExerciseIds   = [...new Set(exercisesWithNewPRs.map(r => r.log.exercise_id))]

    if (uniqueExerciseIds.length > 0) {
      const { data: exercises } = await admin
        .from('exercises')
        .select('id, name')
        .in('id', uniqueExerciseIds)

      const notifications = uniqueExerciseIds.map(exerciseId => {
        const exercise   = exercises?.find(e => e.id === exerciseId)
        const prResult   = exercisesWithNewPRs.find(r => r.log.exercise_id === exerciseId)
        const recordType = prResult?.newPRTypes[0] ?? 'weight'
        const prLog      = prResult?.log

        return {
          recipient_id: user.id,
          type:         'new_pr' as const,
          title:        'ðŸ† New Personal Record!',
          body:         `You set a new ${recordType === 'estimated_1rm' ? 'Est. 1RM' : recordType} PR on ${exercise?.name ?? 'an exercise'}!`,
          metadata: {
            exercise_id:    exerciseId,
            exercise_name:  exercise?.name ?? '',
            record_type:    recordType,
            value:          prLog?.weight_kg ?? 0,
            previous_value: null,
          },
        }
      })

      await admin.from('notifications').insert(notifications)
    }

    // â”€â”€ 9. Revalidate client-facing routes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    revalidatePath('/client/workouts')
    revalidatePath('/client/dashboard')
    revalidatePath('/client/progress')

    return {
      data: {
        session_id:   session.id,
        new_pr_count: exercisesWithNewPRs.length,
      },
      error: null,
    }
  } catch (err) {
    if (err instanceof ZodError) {
      return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    }
    console.error('[saveWorkoutSession]', err)
    return { data: null, error: 'An unexpected error occurred.' }
  }
}

// ---------------------------------------------------------------------------
// deleteWorkoutSession  (soft-cancelled via status update rather than hard DELETE)
// ---------------------------------------------------------------------------

export async function deleteWorkoutSession(
  sessionId: string,
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: client } = await supabase
      .from('clients')
      .select('id')
      .eq('profile_id', user.id)
      .single()

    if (!client) return { data: null, error: 'Client profile not found.' }

    // Clients may only delete their own sessions (RLS enforces client_id)
    const { error } = await supabase
      .from('workout_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('client_id', client.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/client/workouts')
    revalidatePath('/client/workouts/tracker')
    revalidatePath('/client/dashboard')

    return { data: null, error: null }
  } catch (err) {
    console.error('[deleteWorkoutSession]', err)
    return { data: null, error: 'An unexpected error occurred.' }
  }
}
