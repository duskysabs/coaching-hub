import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/types/database.types'

// ---------------------------------------------------------------------------
// Route classification
// ---------------------------------------------------------------------------

/**
 * Paths that are always accessible without a valid session.
 * /auth/callback must be public so token exchange happens before a session exists.
 * /onboarding is NOT public — users must be authenticated to update their password.
 *   It is protected from the redirect loop by NOT being a /client/* route, so the
 *   onboarding gate never fires on it.
 * /invite is kept public for the implicit-flow page (legacy, currently unused).
 */
const PUBLIC_PATHS = new Set(['/login', '/auth/callback', '/invite'])

/** URL prefix that belongs exclusively to users with role === 'coach'. */
const COACH_PREFIX = '/coach'

/** URL prefix that belongs exclusively to users with role === 'client'. */
const CLIENT_PREFIX = '/client'

// ---------------------------------------------------------------------------
// Edge Middleware
// ---------------------------------------------------------------------------

export async function middleware(request: NextRequest) {
  /**
   * We must clone the response so we can attach refreshed session cookies
   * on every pass through the edge — this is the Supabase SSR contract.
   */
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          // Write refreshed cookies to the request first so the new tokens are
          // carried in the request that NextResponse.next() receives.
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          )
          // Create the response once with ALL updated cookies so downstream RSCs
          // see the refreshed tokens. Recreating inside the forEach would drop
          // earlier cookies and trigger "refresh_token_already_used" races.
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  /**
   * Always call getUser() — never getSession() — to re-validate the JWT and
   * trigger a token refresh if needed. All RSCs in the same render share one
   * Supabase client via React.cache (lib/supabase/server.ts) so this refresh
   * happens exactly once per request, eliminating the "already_used" race.
   */
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // ── 1. Public paths ──────────────────────────────────────────────────────
  if (PUBLIC_PATHS.has(pathname)) {
    if (user && !userError) {
      // Read role from user_metadata to avoid a DB round-trip on redirect.
      // Falls back to a DB lookup only when metadata role is absent (legacy users).
      let role = user.user_metadata?.role as string | undefined
      if (!role) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .single()
        role = profile?.role
      }
      const url = request.nextUrl.clone()
      url.pathname = role === 'coach' ? '/coach/dashboard' : '/client/checkins'
      return NextResponse.redirect(url)
    }
    return supabaseResponse
  }

  // ── 2. Authentication gate ───────────────────────────────────────────────
  if (!user || userError) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    if (pathname !== '/') url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }

  // ── 3. Role-based access control ────────────────────────────────────────
  const isCoachRoute  = pathname.startsWith(COACH_PREFIX)
  const isClientRoute = pathname.startsWith(CLIENT_PREFIX)

  if (isCoachRoute || isClientRoute) {
    // Read role from JWT metadata first (zero extra DB calls).
    // If missing (coach accounts or older users), fall back to DB.
    let role = user.user_metadata?.role as string | undefined
    if (!role) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

      if (profileError || !profile) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        return NextResponse.redirect(url)
      }
      role = profile.role
    }

    if (isCoachRoute && role !== 'coach') {
      const url = request.nextUrl.clone()
      url.pathname = '/client/checkins'
      return NextResponse.redirect(url)
    }

    if (isClientRoute && role !== 'client') {
      const url = request.nextUrl.clone()
      url.pathname = '/coach/dashboard'
      return NextResponse.redirect(url)
    }

    // ── Onboarding gate ────────────────────────────────────────────────────
    if (isClientRoute && role === 'client') {
      const onboardingDone = user.user_metadata?.onboarding_completed === true
      if (!onboardingDone) {
        const url = request.nextUrl.clone()
        url.pathname = '/onboarding'
        return NextResponse.redirect(url)
      }
    }
  }

  return supabaseResponse
}

// ---------------------------------------------------------------------------
// Matcher — exclude static assets and Next.js internals
// ---------------------------------------------------------------------------

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
