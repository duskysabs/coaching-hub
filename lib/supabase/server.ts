import { createServerClient } from '@supabase/ssr'
import { cookies }            from 'next/headers'
import { cache }              from 'react'
import type { Database }      from '@/types/database.types'

/**
 * Server-side Supabase client for use in:
 *   - React Server Components (RSC)
 *   - Server Actions
 *   - Route Handlers (when the user session is needed)
 *
 * Wrapped with React.cache so the client is instantiated at most ONCE per
 * server request, regardless of how many RSCs call createClient().
 * This prevents multiple concurrent token-refresh races that produce
 * "refresh_token_already_used" errors when the access token is near expiry.
 *
 * NOTE: This function is async because `cookies()` returns a Promise in
 * Next.js 15 (the new async request-store API).
 */
export const createClient = cache(async () => {
  const cookieStore = await cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options)
            })
          } catch {
            // `setAll` may be called from a Server Component where the response
            // has already been committed. This is safe to ignore because the
            // middleware is responsible for refreshing sessions in that case.
          }
        },
      },
    },
  )
})
