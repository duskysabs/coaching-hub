'use client'

// =============================================================================
// Invite Callback Page  —  /invite
//
// This is the landing page for Supabase invite emails.
// Why a CLIENT component instead of a server route handler:
//
//   Supabase inviteUserByEmail uses the "implicit" auth flow. After verifying
//   the OTP token on its own servers, Supabase redirects the browser to:
//     https://yourapp.com/invite#access_token=xxx&refresh_token=yyy&type=invite
//
//   The hash fragment (#...) is NEVER sent to the server — it is 100%
//   client-side only. A server Route Handler would receive a request with no
//   token information and fall through to an error redirect.
//
//   This page runs in the browser, lets the Supabase JS client auto-detect
//   the hash tokens (detectSessionInUrl: true by default), then waits for
//   the SIGNED_IN event before routing to /onboarding.
// =============================================================================

import { useEffect, useState } from 'react'
import { useRouter }           from 'next/navigation'
import { createClient }        from '@/lib/supabase/client'
import { Loader2 }             from 'lucide-react'

export default function InvitePage() {
  const router  = useRouter()
  const [status, setStatus] = useState<'loading' | 'error'>('loading')
  const [errMsg, setErrMsg] = useState('')

  useEffect(() => {
    const supabase = createClient()

    // The Supabase browser client automatically reads access_token /
    // refresh_token from window.location.hash on initialization and fires
    // onAuthStateChange with SIGNED_IN once the session is established.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === 'SIGNED_IN' && session) {
          // Always go to onboarding for invite flow — the client needs to
          // set a password and confirm their details.
          router.replace('/onboarding')
          return
        }

        if (event === 'INITIAL_SESSION' && !session) {
          // No session found in hash — something went wrong or the link
          // has already been used. Fall back to login.
          setStatus('error')
          setErrMsg('This invite link has already been used or has expired. Please ask your coach to resend the invite.')
        }
      },
    )

    // Safety timeout — if nothing fires in 8 s, show an error
    const timer = setTimeout(() => {
      setStatus('error')
      setErrMsg('The invite link timed out. Please ask your coach to resend the invite.')
    }, 8_000)

    return () => {
      subscription.unsubscribe()
      clearTimeout(timer)
    }
  }, [router])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4">
      <div className="w-full max-w-sm text-center">
        {/* Logo */}
        <div className="mx-auto mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600">
          <span className="text-lg font-black text-white">C</span>
        </div>

        {status === 'loading' ? (
          <>
            <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-indigo-400" />
            <p className="text-sm font-medium text-zinc-300">Verifying your invite…</p>
            <p className="mt-1 text-xs text-zinc-600">This will only take a moment.</p>
          </>
        ) : (
          <>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-950/40 border border-red-800/40">
              <span className="text-xl">⚠</span>
            </div>
            <p className="text-sm font-medium text-zinc-200">Invite link problem</p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">{errMsg}</p>
            <button
              onClick={() => router.push('/login')}
              className="mt-5 text-xs text-indigo-400 hover:underline"
            >
              Go to login →
            </button>
          </>
        )}
      </div>
    </div>
  )
}
