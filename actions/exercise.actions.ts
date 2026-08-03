'use server'

// =============================================================================
// Exercise Server Actions
// CRUD operations for the coach's personal exercise library.
// All operations are scoped to the authenticated coach's coach_id.
// =============================================================================

import { revalidatePath } from 'next/cache'
import { z, ZodError }    from 'zod'
import { createClient }   from '@/lib/supabase/server'
import type { ActionResult } from '@/types'

// =============================================================================
// Schemas
// =============================================================================

const exerciseBaseSchema = z.object({
  name:             z.string().min(1, 'Name is required').max(100),
  description:      z.string().max(2000).nullable().optional(),
  muscle_groups:    z.array(z.string()).default([]),
  equipment:        z.string().max(100).nullable().optional(),
  movement_pattern: z.enum([
    'push', 'pull', 'hinge', 'squat', 'carry', 'rotation', 'isometric', 'other',
  ]).nullable().optional(),
  video_url:        z.string().url().nullable().optional(),
  thumbnail_url:    z.string().url().nullable().optional(),
  is_public:        z.boolean().default(false),
})

const createExerciseSchema = exerciseBaseSchema
const updateExerciseSchema = exerciseBaseSchema.partial().extend({ id: z.string().uuid() })

// =============================================================================
// createExercise
// =============================================================================

export async function createExercise(
  input: z.infer<typeof createExerciseSchema>,
): Promise<ActionResult<{ exercise_id: string }>> {
  try {
    const validated = createExerciseSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()
    if (profile?.role !== 'coach') return { data: null, error: 'Only coaches can manage exercises.' }

    const { data, error } = await supabase
      .from('exercises')
      .insert({
        coach_id:         user.id,
        name:             validated.name,
        description:      validated.description ?? null,
        muscle_groups:    validated.muscle_groups,
        equipment:        validated.equipment ?? null,
        movement_pattern: validated.movement_pattern ?? null,
        video_url:        validated.video_url ?? null,
        thumbnail_url:    validated.thumbnail_url ?? null,
        is_public:        validated.is_public,
        is_archived:      false,
      })
      .select('id')
      .single()

    if (error || !data) return { data: null, error: error?.message ?? 'Failed to create exercise.' }

    revalidatePath('/coach/exercises')
    return { data: { exercise_id: data.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[createExercise]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// updateExercise
// =============================================================================

export async function updateExercise(
  input: z.infer<typeof updateExerciseSchema>,
): Promise<ActionResult<null>> {
  try {
    const { id, ...fields } = updateExerciseSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    // Ensure coach owns this exercise
    const { data: existing } = await supabase
      .from('exercises')
      .select('coach_id')
      .eq('id', id)
      .single()
    if (!existing || existing.coach_id !== user.id) return { data: null, error: 'Exercise not found.' }

    const { error } = await supabase
      .from('exercises')
      .update({
        ...fields,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/exercises')
    return { data: null, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[updateExercise]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// archiveExercise
// Soft-delete by setting is_archived = true.
// =============================================================================

export async function archiveExercise(exerciseId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('exercises')
      .update({ is_archived: true, updated_at: new Date().toISOString() })
      .eq('id', exerciseId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/exercises')
    return { data: null, error: null }
  } catch (err) {
    console.error('[archiveExercise]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// restoreExercise
// Un-archive an exercise.
// =============================================================================

export async function restoreExercise(exerciseId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('exercises')
      .update({ is_archived: false, updated_at: new Date().toISOString() })
      .eq('id', exerciseId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/exercises')
    return { data: null, error: null }
  } catch (err) {
    console.error('[restoreExercise]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// deleteExercise
// Hard-delete. Only works if coach owns the exercise.
// =============================================================================

export async function deleteExercise(exerciseId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('exercises')
      .delete()
      .eq('id', exerciseId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/exercises')
    return { data: null, error: null }
  } catch (err) {
    console.error('[deleteExercise]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}
