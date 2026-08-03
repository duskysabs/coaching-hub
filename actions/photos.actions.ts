'use server'

// =============================================================================
// Progress Photos Server Actions
//
// File uploads go directly from the browser to Supabase Storage.
// These server actions only handle DB metadata read/write operations.
//
// Storage setup required (one-time, in Supabase dashboard or SQL migration):
// ─────────────────────────────────────────────────────────────────────────────
// 1. Create a PRIVATE bucket named 'progress-photos'
// 2. Add these RLS policies on storage.objects:
//
//    -- Clients upload to their own folder
//    create policy "client_upload"
//      on storage.objects for INSERT to authenticated
//      using (
//        bucket_id = 'progress-photos' AND
//        (storage.foldername(name))[1] = auth.uid()::text
//      );
//
//    -- Clients and their coach can read
//    create policy "client_or_coach_read"
//      on storage.objects for SELECT to authenticated
//      using (
//        bucket_id = 'progress-photos' AND (
//          (storage.foldername(name))[1] = auth.uid()::text
//          OR EXISTS (
//            SELECT 1 FROM public.clients c
//            JOIN public.profiles p ON p.id = c.profile_id
//            WHERE c.coach_id = auth.uid()
//              AND p.id::text = (storage.foldername(name))[1]
//          )
//        )
//      );
//
//    -- Clients can delete their own photos
//    create policy "client_delete"
//      on storage.objects for DELETE to authenticated
//      using (
//        bucket_id = 'progress-photos' AND
//        (storage.foldername(name))[1] = auth.uid()::text
//      );
// =============================================================================

import { revalidatePath }  from 'next/cache'
import { z, ZodError }     from 'zod'
import { createClient }    from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActionResult, ProgressPhoto, PhotoSlot } from '@/types'

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const savePhotoSchema = z.object({
  date:         z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slot:         z.enum(['front', 'side', 'back'] as [PhotoSlot, ...PhotoSlot[]]),
  storagePath:  z.string().min(1).max(500),
  bucket:       z.string().min(1).max(100),
  clientId:     z.string().uuid(),
  notes:        z.string().max(500).nullable().optional(),
})

const deletePhotoSchema = z.object({
  photoId:      z.string().uuid(),
  storagePath:  z.string().min(1).max(500),
  bucket:       z.string().min(1).max(100),
})

// ---------------------------------------------------------------------------
// saveProgressPhoto
// Upserts a progress_photos row after the client has uploaded the file.
// ON CONFLICT (client_id, date, slot) → update storage_path, notes.
// ---------------------------------------------------------------------------

export async function saveProgressPhoto(
  input: z.infer<typeof savePhotoSchema>,
): Promise<ActionResult<ProgressPhoto>> {
  try {
    const validated = savePhotoSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    // Verify the client_id belongs to the authenticated user
    const { data: clientRow } = await supabase
      .from('clients')
      .select('id')
      .eq('id', validated.clientId)
      .eq('profile_id', user.id)
      .single()

    if (!clientRow) return { data: null, error: 'Forbidden: client not found for current user.' }

    const admin = createAdminClient()

    const { data, error } = await admin
      .from('progress_photos')
      .upsert(
        {
          client_id:      validated.clientId,
          date:           validated.date,
          slot:           validated.slot,
          storage_path:   validated.storagePath,
          storage_bucket: validated.bucket,
          notes:          validated.notes ?? null,
        },
        { onConflict: 'client_id,date,slot' },
      )
      .select()
      .single()

    if (error) return { data: null, error: error.message }

    revalidatePath('/client/photos')
    return { data: data as ProgressPhoto, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// deleteProgressPhoto
// Deletes the Storage object AND the progress_photos metadata row.
// ---------------------------------------------------------------------------

export async function deleteProgressPhoto(
  input: z.infer<typeof deletePhotoSchema>,
): Promise<ActionResult<null>> {
  try {
    const validated = deletePhotoSchema.parse(input)

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: null, error: 'Not authenticated.' }

    // Load the photo to verify ownership before deleting
    const { data: photo } = await supabase
      .from('progress_photos')
      .select('id, storage_path, storage_bucket, client_id, clients!inner(profile_id)')
      .eq('id', validated.photoId)
      .single()

    if (!photo) return { data: null, error: 'Photo not found.' }

    const isOwner =
      (photo as any).clients?.profile_id === user.id

    if (!isOwner) return { data: null, error: 'Forbidden.' }

    const admin = createAdminClient()

    // Delete Storage object
    const { error: storageError } = await supabase.storage
      .from(validated.bucket)
      .remove([validated.storagePath])

    // Non-fatal: file may have already been removed; still delete the metadata row
    if (storageError) {
      console.warn('[deleteProgressPhoto] Storage delete warning:', storageError.message)
    }

    // Delete DB row
    const { error: dbError } = await admin
      .from('progress_photos')
      .delete()
      .eq('id', validated.photoId)

    if (dbError) return { data: null, error: dbError.message }

    revalidatePath('/client/photos')
    return { data: null, error: null }
  } catch (err) {
    if (err instanceof ZodError) return { data: null, error: err.issues[0]?.message ?? 'Validation error.' }
    return { data: null, error: 'Unexpected error.' }
  }
}

// ---------------------------------------------------------------------------
// getProgressPhotosByDate (server-side — for Server Components)
// Returns all photo metadata rows for a given client + date.
// ---------------------------------------------------------------------------

export async function getProgressPhotosByDate(
  clientId: string,
  date: string,
): Promise<ActionResult<ProgressPhoto[]>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { data: null, error: 'Not authenticated.' }

    const { data, error } = await supabase
      .from('progress_photos')
      .select('*')
      .eq('client_id', clientId)
      .eq('date', date)
      .order('slot')

    if (error) return { data: null, error: error.message }
    return { data: (data ?? []) as ProgressPhoto[], error: null }
  } catch {
    return { data: null, error: 'Unexpected error.' }
  }
}
