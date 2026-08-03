'use client'

// =============================================================================
// New Client Page  —  /coach/clients/new
//
// Invite form with extended initial-data fields:
//   • Name, Email, Goal (required / optional)
//   • Starting weight, height, date-of-birth  (coach fills on client's behalf)
//
// Invite flow: inviteClient() → client receives email → clicks link →
//   /auth/callback → /onboarding (set password + confirm details)
// =============================================================================

import React, { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link          from 'next/link'
import {
  UserPlus, ChevronLeft, Mail, User, Target,
  CheckCircle, XCircle, Loader2, Scale, Ruler, Calendar, Lock, Eye, EyeOff,
} from 'lucide-react'
import { inviteClient } from '@/actions/client.actions'
import { Button }       from '@/components/ui/button'
import { Input }        from '@/components/ui/input'
import { Label }        from '@/components/ui/label'
import { cn }           from '@/lib/utils'

// =============================================================================
// Page
// =============================================================================

export default function NewClientPage() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError]    = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [showPwd, setShowPwd] = useState(false)
  const [form, setForm] = useState({
    full_name:     '',
    email:         '',
    goal:          '',
    temp_password: '',
    weight_kg:     '',
    height_cm:     '',
    dob:           '',
  })

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setForm(f => ({ ...f, [e.target.name]: e.target.value }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await inviteClient({
        full_name:     form.full_name,
        email:         form.email,
        temp_password: form.temp_password,
        goal:          form.goal  || undefined,
        weight_kg:     form.weight_kg  ? parseFloat(form.weight_kg)  : undefined,
        height_cm:     form.height_cm  ? parseFloat(form.height_cm)  : undefined,
        date_of_birth: form.dob        || undefined,
      })

      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(true)
        setTimeout(() => router.push('/coach/clients'), 1800)
      }
    })
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-lg px-6 py-12">

        {/* ── Back link ──────────────────────────────────────────────── */}
        <Link
          href="/coach/clients"
          className="mb-8 flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-300"
        >
          <ChevronLeft className="h-4 w-4" />
          Back to clients
        </Link>

        {/* ── Card ───────────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-8">

          {success ? (
            /* ── Success state ─────────────────────────────────────── */
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-950/40 border border-emerald-800/40">
                <CheckCircle className="h-8 w-8 text-emerald-400" />
              </div>
              <div>
                <p className="text-lg font-semibold text-zinc-100">Client added!</p>
                <p className="mt-1 text-sm text-zinc-500">
                  <span className="font-medium text-zinc-300">{form.full_name}</span> can now log in at{' '}
                  <span className="font-medium text-zinc-300">{form.email}</span> with the temporary password you set.
                  They'll be prompted to change it on first login. Redirecting…
                </p>
              </div>
            </div>
          ) : (
            /* ── Form ──────────────────────────────────────────────── */
            <>
              <div className="mb-7 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-900/40 border border-indigo-800/40 text-indigo-400">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-zinc-100">Add a New Client</h1>
                  <p className="text-sm text-zinc-500">Set a temporary password — they'll change it on first login.</p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">

                {/* Full name */}
                <div>
                  <Label htmlFor="full_name" className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-zinc-500" />
                    Full name
                  </Label>
                  <Input
                    id="full_name"
                    name="full_name"
                    required
                    autoFocus
                    value={form.full_name}
                    onChange={handleChange}
                    placeholder="Jane Smith"
                    className="mt-1.5"
                  />
                </div>

                {/* Email */}
                <div>
                  <Label htmlFor="email" className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-zinc-500" />
                    Email address
                  </Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    required
                    value={form.email}
                    onChange={handleChange}
                    placeholder="jane@example.com"
                    className="mt-1.5"
                  />
                </div>

                {/* Goal */}
                <div>
                  <Label htmlFor="goal" className="flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5 text-zinc-500" />
                    Goal{' '}
                    <span className="font-normal text-zinc-600">(optional)</span>
                  </Label>
                  <Input
                    id="goal"
                    name="goal"
                    value={form.goal}
                    onChange={handleChange}
                    placeholder="e.g. Lose 10 kg in 6 months"
                    className="mt-1.5"
                  />
                </div>

                {/* Temporary password */}
                <div>
                  <Label htmlFor="temp_password" className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-zinc-500" />
                    Temporary password
                  </Label>
                  <p className="mb-1.5 mt-0.5 text-xs text-zinc-600">
                    Share this with your client — they'll set their own password during onboarding.
                  </p>
                  <div className="relative">
                    <Input
                      id="temp_password"
                      name="temp_password"
                      type={showPwd ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={form.temp_password}
                      onChange={handleChange}
                      placeholder="Min. 8 characters"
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
                </div>

                {/* ── Starting metrics (optional) ────────────────────── */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-4 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Starting metrics <span className="font-normal normal-case text-zinc-700">— optional, client can update later</span>
                  </p>

                  <div className="grid grid-cols-2 gap-4">
                    {/* Weight */}
                    <div>
                      <Label htmlFor="weight_kg" className="flex items-center gap-1.5">
                        <Scale className="h-3.5 w-3.5 text-zinc-500" />
                        Weight
                      </Label>
                      <div className="relative mt-1.5">
                        <Input
                          id="weight_kg"
                          name="weight_kg"
                          type="number"
                          min="20"
                          max="300"
                          step="0.1"
                          value={form.weight_kg}
                          onChange={handleChange}
                          placeholder="75.0"
                          className="pr-9"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500">kg</span>
                      </div>
                    </div>

                    {/* Height */}
                    <div>
                      <Label htmlFor="height_cm" className="flex items-center gap-1.5">
                        <Ruler className="h-3.5 w-3.5 text-zinc-500" />
                        Height
                      </Label>
                      <div className="relative mt-1.5">
                        <Input
                          id="height_cm"
                          name="height_cm"
                          type="number"
                          min="100"
                          max="250"
                          step="1"
                          value={form.height_cm}
                          onChange={handleChange}
                          placeholder="175"
                          className="pr-9"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500">cm</span>
                      </div>
                    </div>
                  </div>

                  {/* Date of birth */}
                  <div>
                    <Label htmlFor="dob" className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                      Date of birth
                    </Label>
                    <Input
                      id="dob"
                      name="dob"
                      type="date"
                      value={form.dob}
                      onChange={handleChange}
                      max={new Date().toISOString().split('T')[0]}
                      className="mt-1.5"
                    />
                  </div>
                </div>

                {/* Error banner */}
                {error && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-red-900/50 bg-red-950/20 px-4 py-3">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <p className="text-sm text-red-300">{error}</p>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <Button type="button" variant="outline" asChild>
                    <Link href="/coach/clients">Cancel</Link>
                  </Button>
                  <Button
                    type="submit"
                    disabled={pending || !form.full_name.trim() || !form.email.trim() || form.temp_password.length < 8}
                  >
                    {pending
                      ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      : <UserPlus className="mr-1.5 h-4 w-4" />}
                    Send Invite
                  </Button>
                </div>

              </form>
            </>
          )}
        </div>

        {/* ── Tip ────────────────────────────────────────────────────── */}
        {!success && (
          <p className="mt-4 text-center text-xs text-zinc-700">
            If the email is already registered, the client will be linked to your roster
            without a new invite being sent.
          </p>
        )}

      </div>
    </div>
  )
}
