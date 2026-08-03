'use server'

// =============================================================================
// Program & Template Server Actions
// Covers: program lifecycle, week/day management, template assignment,
// and the critical "assign to client with snapshot" flow.
// =============================================================================

import { revalidatePath }  from 'next/cache'
import { redirect }        from 'next/navigation'
import { z, ZodError }     from 'zod'

import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult, ProgramSnapshot, ProgramSnapshotWeek, ProgramSnapshotDay, ProgramSnapshotExercise } from '@/types'

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const createProgramSchema = z.object({
  name:           z.string().min(1).max(100),
  description:    z.string().max(1000).nullable().optional(),
  duration_weeks: z.number().int().min(1).max(52),
})

const updateProgramDaySchema = z.object({
  program_week_id: z.string().uuid(),
  day_number:      z.number().int().min(1).max(7),
  template_id:     z.string().uuid().nullable(),
  name:            z.string().max(100).nullable().optional(),
  is_rest_day:     z.boolean().optional(),
  notes:           z.string().max(500).nullable().optional(),
})

const assignProgramSchema = z.object({
  program_id:  z.string().uuid(),
  client_id:   z.string().uuid(),
  start_date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes:       z.string().max(1000).nullable().optional(),
})

// ---------------------------------------------------------------------------
// createProgram
// Creates a program skeleton: one row in programs + duration_weeks week rows
// + 7 day-slot rows per week (all rest days initially).
// Redirects to the builder page on success.
// ---------------------------------------------------------------------------

export async function createProgram(
  input: z.infer<typeof createProgramSchema>,
): Promise<ActionResult<{ program_id: string }>> {
  try {
    const validated = createProgramSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profile?.role !== 'coach') return { data: null, error: 'Only coaches can create programs.' }

    const admin = createAdminClient()

    // 1. Insert program
    const { data: program, error: progErr } = await admin
      .from('programs')
      .insert({
        coach_id:       user.id,
        name:           validated.name,
        description:    validated.description ?? null,
        duration_weeks: validated.duration_weeks,
      })
      .select('id')
      .single()

    if (progErr || !program) return { data: null, error: 'Failed to create program.' }

    // 2. Insert weeks
    const weekRows = Array.from({ length: validated.duration_weeks }, (_, i) => ({
      program_id:  program.id,
      week_number: i + 1,
    }))

    const { data: weeks, error: weekErr } = await admin
      .from('program_weeks')
      .insert(weekRows)
      .select('id, week_number')

    if (weekErr || !weeks) {
      await admin.from('programs').delete().eq('id', program.id)
      return { data: null, error: 'Failed to create program weeks.' }
    }

    // 3. Insert 7 day slots per week (all rest days, no template yet)
    const dayRows = weeks.flatMap(week =>
      Array.from({ length: 7 }, (_, d) => ({
        program_week_id: week.id,
        day_number:      d + 1,
        is_rest_day:     true,
        template_id:     null,
      })),
    )

    const { error: dayErr } = await admin.from('program_days').insert(dayRows)

    if (dayErr) {
      await admin.from('programs').delete().eq('id', program.id)
      return { data: null, error: 'Failed to create program days.' }
    }

    revalidatePath('/coach/programs')
    return { data: { program_id: program.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[createProgram]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// updateProgramDay
// Upserts a program_days row â€” the primary mutation from the drag-and-drop
// builder.  Dropping a template sets template_id + is_rest_day = false.
// Clearing a cell sets template_id = null + is_rest_day = true.
// ---------------------------------------------------------------------------

export async function updateProgramDay(
  input: z.infer<typeof updateProgramDaySchema>,
): Promise<ActionResult<{ day_id: string }>> {
  try {
    const validated = updateProgramDaySchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    // Verify the coach owns the program week
    const { data: week } = await supabase
      .from('program_weeks')
      .select('id, programs!inner(coach_id)')
      .eq('id', validated.program_week_id)
      .single()

    if (!week || (week.programs as any).coach_id !== user.id) {
      return { data: null, error: 'Forbidden.' }
    }

    const admin = createAdminClient()

    const { data, error } = await admin
      .from('program_days')
      .upsert(
        {
          program_week_id: validated.program_week_id,
          day_number:      validated.day_number,
          template_id:     validated.template_id,
          name:            validated.name            ?? null,
          is_rest_day:     validated.template_id === null ? true : (validated.is_rest_day ?? false),
          notes:           validated.notes           ?? null,
        },
        { onConflict: 'program_week_id,day_number' },
      )
      .select('id')
      .single()

    if (error) return { data: null, error: error.message }

    return { data: { day_id: data.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[updateProgramDay]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// assignProgramToClient
//
// The critical isolation step.  This action:
//   1. Fetches the full program tree (weeks â†’ days â†’ templates â†’ exercises)
//   2. Serialises it into a ProgramSnapshot JSONB object
//   3. Writes the assigned_programs row with the immutable snapshot
//
// From this point, any future edits to the master program or its templates
// do NOT affect this client's schedule.
// ---------------------------------------------------------------------------

export async function assignProgramToClient(
  input: z.infer<typeof assignProgramSchema>,
): Promise<ActionResult<{ assigned_program_id: string }>> {
  try {
    const validated = assignProgramSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: coachProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (coachProfile?.role !== 'coach') return { data: null, error: 'Only coaches can assign programs.' }

    const admin = createAdminClient()

    // â”€â”€ Verify coach owns program and client â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const [{ data: program }, { data: client }] = await Promise.all([
      admin.from('programs').select('id, name, description, duration_weeks, coach_id').eq('id', validated.program_id).single(),
      admin.from('clients').select('id, coach_id').eq('id', validated.client_id).single(),
    ])

    if (!program || program.coach_id !== user.id) return { data: null, error: 'Program not found.' }
    if (!client  || client.coach_id  !== user.id) return { data: null, error: 'Client not found.' }

    // â”€â”€ Fetch full program tree for snapshot â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const { data: weeks, error: weeksErr } = await admin
      .from('program_weeks')
      .select(`
        id, week_number, name, notes,
        program_days (
          id, day_number, name, is_rest_day, notes, template_id,
          workout_templates (
            id, name, description, estimated_duration_minutes,
            template_exercises (
              id, position, sets, reps, weight_note, rpe, rest_seconds, notes,
              exercises ( id, name, muscle_groups, equipment )
            )
          )
        )
      `)
      .eq('program_id', validated.program_id)
      .order('week_number', { ascending: true })

    if (weeksErr || !weeks) return { data: null, error: 'Failed to fetch program structure.' }

    // â”€â”€ Build ProgramSnapshot â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const snapshot: ProgramSnapshot = {
      id:             program.id,
      name:           program.name,
      description:    program.description,
      duration_weeks: program.duration_weeks,
      weeks: (weeks as any[]).map((w): ProgramSnapshotWeek => ({
        id:          w.id,
        week_number: w.week_number,
        name:        w.name,
        notes:       w.notes,
        days: ((w.program_days ?? []) as any[])
          .slice()
          .sort((a: any, b: any) => a.day_number - b.day_number)
          .map((d): ProgramSnapshotDay => ({
            id:          d.id,
            day_number:  d.day_number,
            name:        d.name,
            is_rest_day: d.is_rest_day,
            notes:       d.notes,
            template: d.workout_templates
              ? {
                  id:                         d.workout_templates.id,
                  name:                       d.workout_templates.name,
                  description:                d.workout_templates.description,
                  estimated_duration_minutes: d.workout_templates.estimated_duration_minutes,
                  exercises: ((d.workout_templates.template_exercises ?? []) as any[])
                    .slice()
                    .sort((a: any, b: any) => a.position - b.position)
                    .map((te): ProgramSnapshotExercise => ({
                      position:     te.position,
                      exercise_id:  te.exercises?.id ?? '',
                      exercise_name: te.exercises?.name ?? '',
                      sets:         te.sets,
                      reps:         te.reps,
                      weight_note:  te.weight_note,
                      rpe:          te.rpe,
                      rest_seconds: te.rest_seconds,
                      notes:        te.notes,
                    })),
                }
              : null,
          })),
      })),
    }

    // â”€â”€ Calculate end date â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const startDate = new Date(validated.start_date)
    const endDate   = new Date(startDate)
    endDate.setDate(endDate.getDate() + program.duration_weeks * 7 - 1)

    // â”€â”€ Write assigned_programs row â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const { data: assigned, error: assignErr } = await admin
      .from('assigned_programs')
      .insert({
        client_id:        validated.client_id,
        program_id:       validated.program_id,
        assigned_by:      user.id,
        program_snapshot: snapshot as any,
        start_date:       validated.start_date,
        end_date:         endDate.toISOString().split('T')[0],
        status:           'active',
        current_week:     1,
        current_day:      1,
        notes:            validated.notes ?? null,
      })
      .select('id')
      .single()

    if (assignErr || !assigned) return { data: null, error: 'Failed to assign program.' }

    // â”€â”€ Notify client â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const { data: clientProfile } = await admin
      .from('profiles')
      .select('id')
      .eq('id', (await admin.from('clients').select('profile_id').eq('id', validated.client_id).single()).data?.profile_id ?? '')
      .single()

    if (clientProfile) {
      await admin.from('notifications').insert({
        recipient_id: clientProfile.id,
        sender_id:    user.id,
        type:         'program_assigned',
        title:        'ðŸ—“ï¸ New Program Assigned',
        body:         `Your coach assigned "${program.name}" starting ${validated.start_date}.`,
        metadata: {
          assigned_program_id: assigned.id,
          program_name:        program.name,
          start_date:          validated.start_date,
        },
      })
    }

    revalidatePath(`/coach/clients/${validated.client_id}/programs`)
    revalidatePath('/coach/dashboard')

    return { data: { assigned_program_id: assigned.id }, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[assignProgramToClient]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// updateProgram  â€” name / description / archive toggle
// ---------------------------------------------------------------------------

export async function updateProgram(
  programId: string,
  updates: { name?: string; description?: string | null; is_archived?: boolean },
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('programs')
      .update(updates)
      .eq('id', programId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/programs')
    revalidatePath(`/coach/programs/${programId}`)
    return { data: null, error: null }
  } catch (err) {
    console.error('[updateProgram]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// deleteProgram
// Hard-delete a program and all its weeks/days (cascade).
// Only allowed if the coach owns it.
// ---------------------------------------------------------------------------

export async function deleteProgram(programId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('programs')
      .delete()
      .eq('id', programId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/programs')
    return { data: null, error: null }
  } catch (err) {
    console.error('[deleteProgram]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// removeAssignedProgram
// Sets the assigned program's status to 'cancelled'.  The client's tracker
// will stop showing the program immediately on the next server render.
// ---------------------------------------------------------------------------

export async function removeAssignedProgram(
  assignedProgramId: string,
  clientId: string,
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profile?.role !== 'coach') return { data: null, error: 'Only coaches can remove programs.' }

    const admin = createAdminClient()

    // Verify the coach owns this assigned program via the client relationship
    const { data: ap } = await admin
      .from('assigned_programs')
      .select('id, clients!inner(coach_id)')
      .eq('id', assignedProgramId)
      .single()

    if (!ap || (ap.clients as any).coach_id !== user.id) {
      return { data: null, error: 'Forbidden.' }
    }

    const { error } = await admin
      .from('assigned_programs')
      .update({ status: 'cancelled' })
      .eq('id', assignedProgramId)

    if (error) return { data: null, error: error.message }

    revalidatePath(`/coach/clients/${clientId}`)
    revalidatePath('/coach/dashboard')
    return { data: null, error: null }
  } catch (err) {
    console.error('[removeAssignedProgram]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// refreshProgramSnapshot
// Re-fetches the current master program structure and updates the snapshot
// stored in assigned_programs.  Useful when the coach assigned a program
// before adding templates to some days.
// ---------------------------------------------------------------------------

export async function refreshProgramSnapshot(
  assignedProgramId: string,
  clientId: string,
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profile?.role !== 'coach') return { data: null, error: 'Only coaches can refresh snapshots.' }

    const admin = createAdminClient()

    // Fetch the assigned program to get the original program_id
    const { data: ap } = await admin
      .from('assigned_programs')
      .select('id, program_id, clients!inner(coach_id)')
      .eq('id', assignedProgramId)
      .single()

    if (!ap || (ap.clients as any).coach_id !== user.id) {
      return { data: null, error: 'Forbidden.' }
    }

    const { data: program } = await admin
      .from('programs')
      .select('id, name, description, duration_weeks')
      .eq('id', ap.program_id)
      .single()

    if (!program) return { data: null, error: 'Program not found.' }

    const { data: weeks, error: weeksErr } = await admin
      .from('program_weeks')
      .select(`
        id, week_number, name, notes,
        program_days (
          id, day_number, name, is_rest_day, notes, template_id,
          workout_templates (
            id, name, description, estimated_duration_minutes,
            template_exercises (
              id, position, sets, reps, weight_note, rpe, rest_seconds, notes,
              exercises ( id, name, muscle_groups, equipment )
            )
          )
        )
      `)
      .eq('program_id', ap.program_id)
      .order('week_number', { ascending: true })

    if (weeksErr || !weeks) return { data: null, error: 'Failed to fetch program structure.' }

    const snapshot: ProgramSnapshot = {
      id:             program.id,
      name:           program.name,
      description:    program.description,
      duration_weeks: program.duration_weeks,
      weeks: (weeks as any[]).map((w): ProgramSnapshotWeek => ({
        id:          w.id,
        week_number: w.week_number,
        name:        w.name,
        notes:       w.notes,
        days: ((w.program_days ?? []) as any[])
          .slice()
          .sort((a: any, b: any) => a.day_number - b.day_number)
          .map((d): ProgramSnapshotDay => ({
            id:          d.id,
            day_number:  d.day_number,
            name:        d.name,
            is_rest_day: d.is_rest_day,
            notes:       d.notes,
            template: d.workout_templates
              ? {
                  id:                         d.workout_templates.id,
                  name:                       d.workout_templates.name,
                  description:                d.workout_templates.description,
                  estimated_duration_minutes: d.workout_templates.estimated_duration_minutes,
                  exercises: ((d.workout_templates.template_exercises ?? []) as any[])
                    .slice()
                    .sort((a: any, b: any) => a.position - b.position)
                    .map((te): ProgramSnapshotExercise => ({
                      position:      te.position,
                      exercise_id:   te.exercises?.id ?? '',
                      exercise_name: te.exercises?.name ?? '',
                      sets:          te.sets,
                      reps:          te.reps,
                      weight_note:   te.weight_note,
                      rpe:           te.rpe,
                      rest_seconds:  te.rest_seconds,
                      notes:         te.notes,
                    })),
                }
              : null,
          })),
      })),
    }

    const { error: updateErr } = await admin
      .from('assigned_programs')
      .update({ program_snapshot: snapshot as any })
      .eq('id', assignedProgramId)

    if (updateErr) return { data: null, error: updateErr.message }

    revalidatePath(`/coach/clients/${clientId}`)
    revalidatePath('/client/workouts/tracker')
    revalidatePath('/client/dashboard')
    return { data: null, error: null }
  } catch (err) {
    console.error('[refreshProgramSnapshot]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}
