import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient }             from '@supabase/ssr'
import { cookies }                        from 'next/headers'
import type { Database }                  from '@/types/database.types'

// =============================================================================
// Auth Callback Route  —  /auth/callback
//
// Handles two Supabase auth flows:
//   1. "invite" links sent via inviteUserByEmail — token_hash + type=invite
//   2. Standard magic-link / email confirmation — code exchange (PKCE)
//
// After successful verification, new clients are redirected to /onboarding
// to set a password and fill in their profile details.
// Returning users land on their dashboard.
//
// URL examples that Supabase generates:
//   /auth/callback?token_hash=<hash>&type=invite&next=/onboarding
//   /auth/callback?code=<code>&next=/client/dashboard
// =============================================================================

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)

  const code       = searchParams.get('code')
  const token_hash = searchParams.get('token_hash')
  const type       = searchParams.get('type') ?? ''
  const next       = searchParams.get('next') ?? '/client/dashboard'

  const cookieStore = await cookies()

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          )
        },
      },
    },
  )

  // ── Flow 1: invitation / email confirmation via token_hash ─────────────────
  if (token_hash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash,
      type: type as Parameters<typeof supabase.auth.verifyOtp>[0]['type'],
    })

    if (!error) {
      // Determine destination — invite links always go to onboarding
      const destination =
        type === 'invite' || type === 'signup' ? '/onboarding' : next
      return NextResponse.redirect(new URL(destination, origin))
    }

    return NextResponse.redirect(new URL(`/login?error=verification_failed`, origin))
  }

  // ── Flow 2: PKCE code exchange ─────────────────────────────────────────────
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      return NextResponse.redirect(new URL(next, origin))
    }

    return NextResponse.redirect(new URL(`/login?error=code_exchange_failed`, origin))
  }

  // Fallback — invalid callback, send to login
  return NextResponse.redirect(new URL('/login?error=invalid_callback', origin))
}
