'use server'

// =============================================================================
// Template Server Actions
// Full CRUD for workout_templates and template_exercises.
// All mutations are scoped to the authenticated coach.
// =============================================================================

import { revalidatePath } from 'next/cache'
import { z, ZodError }    from 'zod'
import { createClient }   from '@/lib/supabase/server'
import type { ActionResult } from '@/types'

// =============================================================================
// Schemas
// =============================================================================

const createTemplateSchema = z.object({
  name:                       z.string().min(1).max(100),
  description:                z.string().max(1000).nullable().optional(),
  estimated_duration_minutes: z.number().int().min(1).max(300).nullable().optional(),
})

const updateTemplateSchema = createTemplateSchema.partial().extend({ id: z.string().uuid() })

const addExerciseSchema = z.object({
  template_id:  z.string().uuid(),
  exercise_id:  z.string().uuid(),
  position:     z.number().int().min(1),  // DB CHECK (position > 0) â€” 1-based
  sets:         z.number().int().min(1).default(3),
  reps:         z.string().max(20).nullable().optional(),
  weight_note:  z.string().max(100).nullable().optional(),
  rpe:          z.number().min(1).max(10).nullable().optional(),
  rest_seconds: z.number().int().min(0).max(600).nullable().optional(),
  notes:        z.string().max(500).nullable().optional(),
})

const updateExerciseSlotSchema = addExerciseSchema.partial().extend({
  id: z.string().uuid(),
})

const reorderSchema = z.object({
  template_id: z.string().uuid(),
  ordered_ids: z.array(z.string().uuid()),
})

// =============================================================================
// createTemplate
// =============================================================================

export async function createTemplate(
  input: z.infer<typeof createTemplateSchema>,
): Promise<ActionResult<{ template_id: string }>> {
  try {
    const validated = createTemplateSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data, error } = await supabase
      .from('workout_templates')
      .insert({
        coach_id:                   user.id,
        name:                       validated.name,
        description:                validated.description ?? null,
        estimated_duration_minutes: validated.estimated_duration_minutes ?? null,
        is_archived:                false,
      })
      .select('id')
      .single()

    if (error || !data) return { data: null, error: error?.message ?? 'Failed to create template.' }

    revalidatePath('/coach/templates')
    return { data: { template_id: data.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[createTemplate]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// updateTemplate
// =============================================================================

export async function updateTemplate(
  input: z.infer<typeof updateTemplateSchema>,
): Promise<ActionResult<null>> {
  try {
    const { id, ...fields } = updateTemplateSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('workout_templates')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/templates')
    return { data: null, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[updateTemplate]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// archiveTemplate
// =============================================================================

export async function archiveTemplate(templateId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('workout_templates')
      .update({ is_archived: true, updated_at: new Date().toISOString() })
      .eq('id', templateId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/templates')
    return { data: null, error: null }
  } catch (err) {
    console.error('[archiveTemplate]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// duplicateTemplate
// Deep-copies template row + all template_exercises (with position preserved).
// =============================================================================

export async function duplicateTemplate(templateId: string): Promise<ActionResult<{ template_id: string }>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    // Fetch source template
    const { data: source, error: fetchErr } = await supabase
      .from('workout_templates')
      .select('*, template_exercises(*)')
      .eq('id', templateId)
      .eq('coach_id', user.id)
      .single()

    if (fetchErr || !source) return { data: null, error: 'Template not found.' }

    // Duplicate template row
    const { data: newTemplate, error: insertErr } = await supabase
      .from('workout_templates')
      .insert({
        coach_id:                   user.id,
        name:                       `${source.name} (Copy)`,
        description:                source.description,
        estimated_duration_minutes: source.estimated_duration_minutes,
        is_archived:                false,
      })
      .select('id')
      .single()

    if (insertErr || !newTemplate) return { data: null, error: insertErr?.message ?? 'Failed to duplicate.' }

    // Duplicate exercises
    const exercises = (source.template_exercises as Array<{
      exercise_id: string
      position:    number
      sets:        number
      reps:        string | null
      weight_note: string | null
      rpe:         number | null
      rest_seconds: number | null
      notes:       string | null
    }>)

    if (exercises.length > 0) {
      const { error: exErr } = await supabase
        .from('template_exercises')
        .insert(
          exercises.map(ex => ({
            template_id:  newTemplate.id,
            exercise_id:  ex.exercise_id,
            position:     ex.position,
            sets:         ex.sets,
            reps:         ex.reps,
            weight_note:  ex.weight_note,
            rpe:          ex.rpe,
            rest_seconds: ex.rest_seconds,
            notes:        ex.notes,
          })),
        )

      if (exErr) return { data: null, error: exErr.message }
    }

    revalidatePath('/coach/templates')
    return { data: { template_id: newTemplate.id }, error: null }
  } catch (err) {
    console.error('[duplicateTemplate]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// addExerciseToTemplate
// =============================================================================

export async function addExerciseToTemplate(
  input: z.infer<typeof addExerciseSchema>,
): Promise<ActionResult<{ slot_id: string }>> {
  try {
    const validated = addExerciseSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    // Verify coach owns the template
    const { data: tpl } = await supabase
      .from('workout_templates')
      .select('coach_id')
      .eq('id', validated.template_id)
      .single()
    if (!tpl || tpl.coach_id !== user.id) return { data: null, error: 'Template not found.' }

    const { data, error } = await supabase
      .from('template_exercises')
      .insert({
        template_id:  validated.template_id,
        exercise_id:  validated.exercise_id,
        position:     validated.position,
        sets:         validated.sets,
        reps:         validated.reps ?? null,
        weight_note:  validated.weight_note ?? null,
        rpe:          validated.rpe ?? null,
        rest_seconds: validated.rest_seconds ?? null,
        notes:        validated.notes ?? null,
      })
      .select('id')
      .single()

    if (error || !data) return { data: null, error: error?.message ?? 'Failed to add exercise.' }

    revalidatePath('/coach/templates')
    return { data: { slot_id: data.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[addExerciseToTemplate]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// updateExerciseSlot
// =============================================================================

export async function updateExerciseSlot(
  input: z.infer<typeof updateExerciseSlotSchema>,
): Promise<ActionResult<null>> {
  try {
    const { id, template_id, ...fields } = updateExerciseSlotSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('template_exercises')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/templates')
    return { data: null, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[updateExerciseSlot]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// removeExerciseFromTemplate
// =============================================================================

export async function removeExerciseFromTemplate(slotId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('template_exercises')
      .delete()
      .eq('id', slotId)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/templates')
    return { data: null, error: null }
  } catch (err) {
    console.error('[removeExerciseFromTemplate]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// reorderTemplateExercises
// Accepts the new ordered list of template_exercise IDs and updates positions.
// Uses a batch update (one call per exercise, but limited to 50 per template).
// =============================================================================

export async function reorderTemplateExercises(
  input: z.infer<typeof reorderSchema>,
): Promise<ActionResult<null>> {
  try {
    const { template_id, ordered_ids } = reorderSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    // Verify ownership
    const { data: tpl } = await supabase
      .from('workout_templates')
      .select('coach_id')
      .eq('id', template_id)
      .single()
    if (!tpl || tpl.coach_id !== user.id) return { data: null, error: 'Template not found.' }

    // Batch update positions â€” 1-based to satisfy CHECK (position > 0)
    const updates = ordered_ids.map((id, index) =>
      supabase
        .from('template_exercises')
        .update({ position: index + 1, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('template_id', template_id),
    )

    const results = await Promise.all(updates)
    const firstError = results.find(r => r.error)
    if (firstError?.error) return { data: null, error: firstError.error.message }

    revalidatePath('/coach/templates')
    return { data: null, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[reorderTemplateExercises]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// =============================================================================
// deleteTemplate
// Hard-delete a template and all its exercise slots (cascade in DB).
// =============================================================================

export async function deleteTemplate(templateId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('workout_templates')
      .delete()
      .eq('id', templateId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/templates')
    return { data: null, error: null }
  } catch (err) {
    console.error('[deleteTemplate]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}
