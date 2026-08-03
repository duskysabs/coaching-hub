'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff, Zap, Loader2, AlertCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Please enter a valid email address'),
  password: z
    .string()
    .min(1, 'Password is required')
    .min(8, 'Password must be at least 8 characters'),
})

type LoginFormValues = z.infer<typeof loginSchema>

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function LoginPage() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const [showPassword, setShowPassword] = useState(false)
  const [serverError,  setServerError]  = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  async function onSubmit(values: LoginFormValues) {
    setServerError(null)

    const supabase = createClient()
    const { data, error } = await supabase.auth.signInWithPassword({
      email:    values.email.toLowerCase().trim(),
      password: values.password,
    })

    if (error) {
      setServerError(
        error.message.toLowerCase().includes('invalid login')
          ? 'The email or password you entered is incorrect.'
          : error.message,
      )
      return
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .single()

    // Cache role in user_metadata so future middleware requests can read it
    // from the JWT without making a DB round-trip.
    if (profile?.role && data.user.user_metadata?.role !== profile.role) {
      await supabase.auth.updateUser({ data: { role: profile.role } })
    }

    const fallback = profile?.role === 'coach' ? '/coach/dashboard' : '/client/checkins'
    const next     = searchParams.get('next')
    const destination =
      next && next.startsWith('/') && !next.startsWith('//') ? next : fallback

    router.push(destination)
    router.refresh()
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-8 flex flex-col items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 shadow-lg shadow-indigo-500/30">
          <Zap className="h-6 w-6 text-white" />
        </div>
        <div className="space-y-0.5 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Coaching Hub
          </h1>
          <p className="text-sm text-zinc-500">Sign in to your account</p>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 shadow-2xl backdrop-blur-sm">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">

          {serverError && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-800/50 bg-red-950/40 px-4 py-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p className="text-sm leading-snug text-red-300">{serverError}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-sm font-medium text-zinc-300">
              Email address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...register('email')}
              placeholder="you@example.com"
              className={cn(
                'block w-full rounded-lg border bg-zinc-800/60 px-3.5 py-2.5',
                'text-sm text-zinc-100 placeholder:text-zinc-500',
                'outline-none transition-colors',
                'focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20',
                errors.email
                  ? 'border-red-500/70 focus:border-red-500'
                  : 'border-zinc-700 hover:border-zinc-600',
              )}
            />
            {errors.email && (
              <p id="email-error" className="text-xs text-red-400">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-sm font-medium text-zinc-300">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
                placeholder="••••••••"
                className={cn(
                  'block w-full rounded-lg border bg-zinc-800/60 px-3.5 py-2.5 pr-10',
                  'text-sm text-zinc-100 placeholder:text-zinc-500',
                  'outline-none transition-colors',
                  'focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20',
                  errors.password
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-zinc-700 hover:border-zinc-600',
                )}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 transition-colors hover:text-zinc-300"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p id="password-error" className="text-xs text-red-400">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className={cn(
              'mt-1 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5',
              'bg-indigo-600 text-sm font-semibold text-white',
              'transition-colors hover:bg-indigo-500 active:bg-indigo-700',
              'focus-visible:outline-none focus-visible:ring-2',
              'focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900',
              'disabled:cursor-not-allowed disabled:opacity-60',
            )}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in…
              </>
            ) : (
              'Sign in'
            )}
          </button>
        </form>
      </div>

      <p className="mt-5 text-center text-xs text-zinc-600">
        Access is by invitation only. Contact your coach to request access.
      </p>
    </div>
  )
}
