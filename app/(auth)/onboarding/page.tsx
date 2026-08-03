'use client'

// =============================================================================
// Client Onboarding Page  —  /onboarding
//
// Reached after accepting the invite magic-link via /auth/callback.
// The client is already authenticated at this point.
// Steps:
//   1. Set password (required — the invite link is single-use)
//   2. Confirm/update their display name
//   3. Enter basic metrics: current weight, height, date of birth
//   4. Redirect to /client/dashboard on completion
// =============================================================================

import React, { useState, useTransition, useEffect } from 'react'
import { useRouter }         from 'next/navigation'
import { createClient }      from '@/lib/supabase/client'
import { Button }            from '@/components/ui/button'
import { Input }             from '@/components/ui/input'
import { Label }             from '@/components/ui/label'
import {
  Lock, User, Scale, Ruler, Calendar,
  ChevronRight, CheckCircle, Loader2, Eye, EyeOff, AlertCircle,
} from 'lucide-react'
import { cn }                from '@/lib/utils'

// =============================================================================
// Helpers
// =============================================================================

function PasswordStrength({ password }: { password: string }) {
  const checks = [
    { label: '8+ characters', ok: password.length >= 8 },
    { label: 'Uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'Number', ok: /\d/.test(password) },
  ]
  const score = checks.filter(c => c.ok).length
  const colour = score === 3 ? 'bg-emerald-500' : score === 2 ? 'bg-amber-500' : 'bg-rose-500'

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex gap-1">
        {[0, 1, 2].map(i => (
          <div
            key={i}
            className={cn('h-1 flex-1 rounded-full transition-colors', i < score ? colour : 'bg-zinc-800')}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
        {checks.map(c => (
          <span key={c.label} className={cn('text-[10px]', c.ok ? 'text-emerald-400' : 'text-zinc-600')}>
            {c.ok ? '✓' : '○'} {c.label}
          </span>
        ))}
      </div>
    </div>
  )
}

// =============================================================================
// Step indicator
// =============================================================================

function StepIndicator({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-2">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'h-1.5 rounded-full transition-all',
            i < current ? 'w-6 bg-indigo-500' : i === current ? 'w-6 bg-indigo-400' : 'w-4 bg-zinc-800',
          )}
        />
      ))}
    </div>
  )
}

// =============================================================================
// Page
// =============================================================================

export default function OnboardingPage() {
  const router  = useRouter()
  const supabase = createClient()

  const [step, setStep]     = useState(0)
  const [pending, startTransition] = useTransition()
  const [error, setError]   = useState<string | null>(null)

  // Step 0 — password
  const [password, setPassword]   = useState('')
  const [confirm, setConfirm]     = useState('')
  const [showPwd, setShowPwd]     = useState(false)

  // Step 1 — name
  const [fullName, setFullName]   = useState('')

  // Step 2 — metrics
  const [weightKg, setWeightKg]   = useState('')
  const [heightCm, setHeightCm]   = useState('')
  const [dob, setDob]             = useState('')

  // Pre-fill name from session
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      const name = user?.user_metadata?.full_name ?? ''
      if (name) setFullName(name)
    })
  }, [])

  // ── Step 0: set password ──────────────────────────────────────────────────
  function handlePasswordStep(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (password.length < 8)           { setError('Password must be at least 8 characters.'); return }
    if (password !== confirm)          { setError('Passwords do not match.'); return }
    if (!/[A-Z]/.test(password))       { setError('Password must contain at least one uppercase letter.'); return }
    if (!/\d/.test(password))          { setError('Password must contain at least one number.'); return }

    startTransition(async () => {
      const { error: updateErr } = await supabase.auth.updateUser({ password })
      if (updateErr) { setError(updateErr.message); return }
      setStep(1)
    })
  }

  // ── Step 1: confirm name ─────────────────────────────────────────────────
  function handleNameStep(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!fullName.trim()) { setError('Please enter your name.'); return }

    startTransition(async () => {
      const { error: updateErr } = await supabase.auth.updateUser({
        data: { full_name: fullName.trim() },
      })
      if (updateErr) { setError(updateErr.message); return }

      // Also update profiles table
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        await supabase.from('profiles').update({ full_name: fullName.trim() }).eq('id', user.id)
      }
      setStep(2)
    })
  }

  // ── Step 2: metrics + finish ─────────────────────────────────────────────
  function handleMetricsStep(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    startTransition(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setError('Session expired. Please sign in again.'); return }

      // Find the clients row for this user
      const { data: clientRow } = await supabase
        .from('clients')
        .select('id')
        .eq('profile_id', user.id)
        .single()

      if (clientRow) {
        const updates: Record<string, unknown> = {
          onboarding_completed_at: new Date().toISOString(),
        }
        if (weightKg) updates.current_weight_kg = parseFloat(weightKg)

        await supabase.from('clients').update(updates).eq('id', clientRow.id)

        // Log as first daily metric entry
        if (weightKg || heightCm) {
          await supabase.from('daily_metrics').upsert({
            client_id:  clientRow.id,
            date:       new Date().toISOString().split('T')[0],
            weight_kg:  weightKg ? parseFloat(weightKg) : null,
          }, { onConflict: 'client_id,date' })
        }
      }

      // Store height + dob in user metadata for display later
      // Also mark onboarding as complete so middleware stops gating
      const meta: Record<string, unknown> = { onboarding_completed: true }
      if (heightCm) meta.height_cm  = parseFloat(heightCm)
      if (dob)      meta.date_of_birth = dob
      await supabase.auth.updateUser({ data: meta })

      setStep(3)
      setTimeout(() => router.replace('/client/dashboard'), 1500)
    })
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 py-12">
      <div className="w-full max-w-md">

        {/* Logo / branding */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600">
            <span className="text-lg font-black text-white">C</span>
          </div>
          <h1 className="text-2xl font-bold text-zinc-100">Welcome aboard!</h1>
          <p className="mt-1 text-sm text-zinc-500">Let's get your account set up.</p>
        </div>

        {/* Step indicator */}
        <div className="mb-6 flex justify-center">
          <StepIndicator current={step} total={3} />
        </div>

        {/* ── Step 0: Password ─────────────────────────────────────────── */}
        {step === 0 && (
          <form onSubmit={handlePasswordStep} className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
              <Lock className="h-4 w-4 text-indigo-400" />
              Set your own password
            </div>
            <p className="text-xs text-zinc-500">
              Your coach set a temporary password to create your account. Choose a new password now that only you know.
            </p>

            <div>
              <Label htmlFor="password">Password</Label>
              <div className="relative mt-1.5">
                <Input
                  id="password"
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  autoFocus
                  placeholder="Create a strong password"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                  tabIndex={-1}
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {password && <PasswordStrength password={password} />}
            </div>

            <div>
              <Label htmlFor="confirm">Confirm password</Label>
              <Input
                id="confirm"
                type="password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                required
                placeholder="Repeat your password"
                className={cn('mt-1.5', confirm && confirm !== password && 'border-rose-700 focus:ring-rose-500')}
              />
              {confirm && confirm !== password && (
                <p className="mt-1 text-xs text-rose-400">Passwords do not match</p>
              )}
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={pending || !password || !confirm}>
              {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Continue <ChevronRight className="ml-1.5 h-4 w-4" />
            </Button>
          </form>
        )}

        {/* ── Step 1: Name ─────────────────────────────────────────────── */}
        {step === 1 && (
          <form onSubmit={handleNameStep} className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
              <User className="h-4 w-4 text-indigo-400" />
              Confirm your name
            </div>

            <div>
              <Label htmlFor="full_name">Full name</Label>
              <Input
                id="full_name"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                required
                autoFocus
                placeholder="Your full name"
                className="mt-1.5"
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={pending || !fullName.trim()}>
              {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Continue <ChevronRight className="ml-1.5 h-4 w-4" />
            </Button>
          </form>
        )}

        {/* ── Step 2: Metrics ──────────────────────────────────────────── */}
        {step === 2 && (
          <form onSubmit={handleMetricsStep} className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
              <Scale className="h-4 w-4 text-indigo-400" />
              Your starting metrics
            </div>
            <p className="text-xs text-zinc-500">
              All fields are optional — you can update these anytime in your profile.
            </p>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="weight" className="flex items-center gap-1.5">
                  <Scale className="h-3 w-3 text-zinc-500" /> Weight
                </Label>
                <div className="relative mt-1.5">
                  <Input
                    id="weight"
                    type="number"
                    min="20"
                    max="300"
                    step="0.1"
                    value={weightKg}
                    onChange={e => setWeightKg(e.target.value)}
                    placeholder="75.0"
                    className="pr-9"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500">kg</span>
                </div>
              </div>

              <div>
                <Label htmlFor="height" className="flex items-center gap-1.5">
                  <Ruler className="h-3 w-3 text-zinc-500" /> Height
                </Label>
                <div className="relative mt-1.5">
                  <Input
                    id="height"
                    type="number"
                    min="100"
                    max="250"
                    step="1"
                    value={heightCm}
                    onChange={e => setHeightCm(e.target.value)}
                    placeholder="175"
                    className="pr-9"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500">cm</span>
                </div>
              </div>
            </div>

            <div>
              <Label htmlFor="dob" className="flex items-center gap-1.5">
                <Calendar className="h-3 w-3 text-zinc-500" /> Date of birth
              </Label>
              <Input
                id="dob"
                type="date"
                value={dob}
                onChange={e => setDob(e.target.value)}
                max={new Date().toISOString().split('T')[0]}
                className="mt-1.5"
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Finish setup
            </Button>

            <button
              type="button"
              onClick={() => {
                startTransition(async () => {
                  const { data: { user } } = await supabase.auth.getUser()
                  if (user) {
                    const { data: clientRow } = await supabase
                      .from('clients').select('id').eq('profile_id', user.id).single()
                    if (clientRow) {
                      await supabase.from('clients')
                        .update({ onboarding_completed_at: new Date().toISOString() })
                        .eq('id', clientRow.id)
                    }
                    // Mark complete in metadata so middleware clears the gate
                    await supabase.auth.updateUser({ data: { onboarding_completed: true } })
                  }
                  router.replace('/client/dashboard')
                })
              }}
              className="w-full text-center text-xs text-zinc-600 hover:text-zinc-400"
            >
              Skip for now
            </button>
          </form>
        )}

        {/* ── Step 3: Done ─────────────────────────────────────────────── */}
        {step === 3 && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-950/40 border border-emerald-800/40">
              <CheckCircle className="h-8 w-8 text-emerald-400" />
            </div>
            <div>
              <p className="text-lg font-semibold text-zinc-100">All set, {fullName.split(' ')[0]}!</p>
              <p className="mt-1 text-sm text-zinc-500">Taking you to your dashboard…</p>
            </div>
            <Loader2 className="h-4 w-4 animate-spin text-zinc-600" />
          </div>
        )}

      </div>
    </div>
  )
}
