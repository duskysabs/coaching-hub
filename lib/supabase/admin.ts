import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

/**
 * Service-role Supabase client. Bypasses RLS entirely.
 *
 * ⚠️  SECURITY: This client must ONLY be instantiated in server-side code:
 *   - Server Actions  (`'use server'` files)
 *   - Route Handlers  (app/api/**)
 *   - Supabase Edge Functions
 *
 * NEVER import this file into a Client Component or expose the service role
 * key to the browser. The key is intentionally omitted from the
 * NEXT_PUBLIC_* namespace.
 *
 * Typical use-cases:
 *   - Creating a new coach profile after auth sign-up (role must be set server-side)
 *   - Inviting / onboarding a new client (coach creates the auth user)
 *   - Writing personal_records (clients cannot write these directly)
 *   - Sending notifications to any recipient
 *   - Running administrative data back-fills
 *
 * Usage:
 *   const adminSupabase = createAdminClient()
 *   await adminSupabase.from('personal_records').upsert({ ... })
 */
export function createAdminClient() {
  const supabaseUrl     = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey  = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      '[createAdminClient] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. ' +
      'Ensure both are set in your server environment (not exposed to the client).',
    )
  }

  return createSupabaseClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      // Disable token auto-refresh — this is a short-lived server-side client
      autoRefreshToken: false,
      persistSession:   false,
    },
  })
}
