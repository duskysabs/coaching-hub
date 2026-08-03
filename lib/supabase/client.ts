import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/types/database.types'

/**
 * Browser-side Supabase client. Safe to call in Client Components and
 * browser-only hooks. Uses the public anon key — RLS enforces all access.
 *
 * Usage:
 *   const supabase = createClient()
 *   const { data } = await supabase.from('profiles').select('*').single()
 */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
}
