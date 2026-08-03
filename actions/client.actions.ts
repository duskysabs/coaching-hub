'use server'

// =============================================================================
// Client Management Server Actions  (coach-facing)
// =============================================================================

import { revalidatePath } from 'next/cache'
import { z, ZodError }    from 'zod'

import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult } from '@/types'

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const inviteClientSchema = z.object({
  email:         z.string().email('Invalid email address'),
  full_name:     z.string().min(1, 'Name is required').max(100),
  temp_password: z.string().min(8, 'Temporary password must be at least 8 characters'),
  goal:          z.string().max(500).nullable().optional(),
  weight_kg:     z.number().min(20).max(300).nullable().optional(),
  height_cm:     z.number().min(100).max(250).nullable().optional(),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
})

const updateClientStatusSchema = z.object({
  client_id: z.string().uuid(),
  status:    z.enum(['active', 'inactive', 'paused']),
})

const updateClientGoalSchema = z.object({
  client_id: z.string().uuid(),
  goal:      z.string().max(500).nullable(),
})

// ---------------------------------------------------------------------------
// inviteClient
// Creates a Supabase Auth user for the client, then creates the matching
// profile and clients rows.  Uses the admin (service role) client throughout
// because regular coaches cannot call supabase.auth.admin directly from the
// browser.
//
// Security notes:
//   â€¢ The new user's role is hard-coded to 'client' â€” it cannot be
//     overridden by any user-supplied input.
//   â€¢ The coach can only create clients for themselves (coach_id = auth.uid()).
// ---------------------------------------------------------------------------

export async function inviteClient(
  input: z.infer<typeof inviteClientSchema>,
): Promise<ActionResult<{ client_id: string; profile_id: string }>> {
  try {
    const validated = inviteClientSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    const { data: coachProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (coachProfile?.role !== 'coach') return { data: null, error: 'Only coaches can invite clients.' }

    const admin = createAdminClient()

    // Check if a user with this email already exists
    const { data: existingUsers } = await admin.auth.admin.listUsers()
    const existingUser = existingUsers?.users?.find(u => u.email === validated.email)

    let clientAuthId: string

    if (existingUser) {
      // User already has an account â€” check they're not already a coach or
      // assigned to a different coach
      const { data: existingProfile } = await admin
        .from('profiles')
        .select('id, role')
        .eq('id', existingUser.id)
        .single()

      if (existingProfile?.role === 'coach') {
        return { data: null, error: 'This email belongs to an existing coach account.' }
      }

      // Check if already a client of this coach
      const { data: existingClient } = await admin
        .from('clients')
        .select('id, coach_id')
        .eq('profile_id', existingUser.id)
        .single()

      if (existingClient?.coach_id === user.id) {
        return { data: null, error: 'This client is already in your roster.' }
      }

      clientAuthId = existingUser.id
    } else {
      // Create a new Supabase Auth user with the coach-supplied temporary password.
      // email_confirm: true skips the confirmation email entirely â€” no magic links.
      // onboarding_completed: false is stored in user_metadata so middleware can
      // gate the client to /onboarding until they've set their own password.
      const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
        email:            validated.email,
        password:         validated.temp_password,
        email_confirm:    true,
        user_metadata: {
          full_name:             validated.full_name,
          role:                  'client',   // cached in JWT so middleware skips DB
          onboarding_completed:  false,
          ...(validated.height_cm     ? { height_cm:      validated.height_cm }     : {}),
          ...(validated.date_of_birth ? { date_of_birth:  validated.date_of_birth } : {}),
        },
      })

      if (createErr || !newUser.user) {
        return { data: null, error: `Failed to create user: ${createErr?.message ?? 'Unknown error'}` }
      }

      clientAuthId = newUser.user.id

      // Create the profile row
      await admin.from('profiles').upsert({
        id:        clientAuthId,
        email:     validated.email,
        full_name: validated.full_name,
        role:      'client',   // ALWAYS 'client' â€” never trust caller input
      })
    }

    // Create clients row (include optional starting metrics from coach)
    const { data: clientRow, error: clientErr } = await admin
      .from('clients')
      .insert({
        profile_id:       clientAuthId,
        coach_id:         user.id,
        goal:             validated.goal       ?? null,
        current_weight_kg: validated.weight_kg ?? null,
        status:           'active',
      })
      .select('id')
      .single()

    if (clientErr || !clientRow) {
      return { data: null, error: `Failed to create client record: ${clientErr?.message}` }
    }

    // Store starting daily metric row if weight was provided
    if (validated.weight_kg) {
      await admin.from('daily_metrics').upsert({
        client_id: clientRow.id,
        date:      new Date().toISOString().split('T')[0],
        weight_kg: validated.weight_kg,
      }, { onConflict: 'client_id,date' })
    }

    // Store height + DOB in user metadata (no dedicated column â€” stored as metadata)
    // Note: for new users these are already set above in createUser; this covers
    // the existing-user path where metadata may need updating.
    if (validated.height_cm || validated.date_of_birth) {
      const meta: Record<string, unknown> = {}
      if (validated.height_cm)     meta.height_cm      = validated.height_cm
      if (validated.date_of_birth) meta.date_of_birth   = validated.date_of_birth
      await admin.auth.admin.updateUserById(clientAuthId, { user_metadata: meta })
    }

    revalidatePath('/coach/clients')
    revalidatePath('/coach/dashboard')

    return { data: { client_id: clientRow.id, profile_id: clientAuthId }, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    console.error('[inviteClient]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// updateClientStatus
// ---------------------------------------------------------------------------

export async function updateClientStatus(
  input: z.infer<typeof updateClientStatusSchema>,
): Promise<ActionResult<null>> {
  try {
    const validated = updateClientStatusSchema.parse(input)

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { data: null, error: 'Not authenticated.' }

    // RLS ensures coach can only update their own clients
    const { error } = await supabase
      .from('clients')
      .update({ status: validated.status })
      .eq('id', validated.client_id)

    if (error) return { data: null, error: error.message }

    revalidatePath('/coach/clients')
    revalidatePath('/coach/dashboard')
    return { data: null, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// updateClientGoal
// ---------------------------------------------------------------------------

export async function updateClientGoal(
  input: z.infer<typeof updateClientGoalSchema>,
): Promise<ActionResult<null>> {
  try {
    const validated = updateClientGoalSchema.parse(input)

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('clients')
      .update({ goal: validated.goal })
      .eq('id', validated.client_id)

    if (error) return { data: null, error: error.message }

    revalidatePath(`/coach/clients/${validated.client_id}`)
    return { data: null, error: null }
  } catch (err) {
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// createCoachNote
// ---------------------------------------------------------------------------

export async function createCoachNote(input: {
  client_id:  string
  content:    string
  is_pinned?: boolean
}): Promise<ActionResult<{ note_id: string }>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { data: null, error: 'Not authenticated.' }

    const { data, error } = await supabase
      .from('coach_notes')
      .insert({
        coach_id:  user.id,
        client_id: input.client_id,
        content:   input.content,
        is_pinned: input.is_pinned ?? false,
      })
      .select('id')
      .single()

    if (error) return { data: null, error: error.message }

    revalidatePath(`/coach/clients/${input.client_id}/notes`)
    return { data: { note_id: data.id }, error: null }
  } catch (err) {
    console.error('[createCoachNote]', err)
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// softDeleteCoachNote  â€” sets deleted_at; audit trigger fires automatically
// ---------------------------------------------------------------------------

export async function softDeleteCoachNote(noteId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { data: null, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('coach_notes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', noteId)
      .eq('coach_id', user.id)

    if (error) return { data: null, error: error.message }
    return { data: null, error: null }
  } catch (err) {
    return { data: null, error: 'Unexpected error.' }
  }
}
