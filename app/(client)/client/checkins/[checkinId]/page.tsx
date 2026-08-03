// =============================================================================
// Check-in Detail  —  /client/checkins/[checkinId]
// Shows the full weekly check-in: all ratings, reflection text, auto-generated
// stats, and any coach response.
// =============================================================================

import { redirect, notFound } from 'next/navigation'
import Link                   from 'next/link'
import { createClient }       from '@/lib/supabase/server'
import {
  ChevronLeft, CheckCircle2, Clock, Flame, Scale, Moon,
  Activity, Dumbbell, MessageSquare, ClipboardCheck,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { WeeklyCheckin } from '@/types'

export const dynamic = 'force-dynamic'

function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  })
}

function RatingBar({ value, max = 10 }: { value: number | null; max?: number }) {
  if (value == null) return <span className="text-sm text-zinc-600">—</span>
  const pct = (value / max) * 100
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
        <div
          className="h-full rounded-full bg-indigo-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-8 text-right text-sm font-bold tabular-nums text-indigo-400">
        {value}/{max}
      </span>
    </div>
  )
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-600">
      {children}
    </p>
  )
}

function StatCard({
  icon: Icon, label, value, sub,
}: {
  icon:  React.FC<{ className?: string }>
  label: string
  value: string
  sub?:  string
}) {
  return (
    <div className="rounded-xl bg-zinc-900/60 px-3 py-2.5">
      <div className="mb-0.5 flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 text-zinc-600" />
        <span className="text-[10px] text-zinc-600">{label}</span>
      </div>
      <p className="text-base font-bold text-zinc-200">{value}</p>
      {sub && <p className="text-[10px] text-zinc-600">{sub}</p>}
    </div>
  )
}

export default async function CheckinDetailPage({
  params,
}: {
  params: Promise<{ checkinId: string }>
}) {
  const { checkinId } = await params

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect(`/login?next=/client/checkins/${checkinId}`)

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()
  if (profile?.role !== 'client') redirect('/coach/dashboard')

  const { data: clientRow } = await supabase
    .from('clients')
    .select('id')
    .eq('profile_id', user.id)
    .single()
  if (!clientRow) redirect('/login')

  const { data: checkin } = await supabase
    .from('weekly_checkins')
    .select('*')
    .eq('id', checkinId)
    .eq('client_id', clientRow.id)   // ensure ownership
    .single()

  if (!checkin) notFound()

  const c = checkin as WeeklyCheckin

  return (
    <main className="min-h-screen bg-zinc-950 pb-24">
      <div className="mx-auto max-w-lg px-4 pt-6">

        {/* ── Back link ─────────────────────────────────────────────── */}
        <Link
          href="/client/checkins"
          className="mb-5 flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-300"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Check-ins
        </Link>

        {/* ── Header ────────────────────────────────────────────────── */}
        <div className="mb-6">
          <div className="flex items-center gap-2.5">
            <ClipboardCheck className="h-5 w-5 text-indigo-400" />
            <h1 className="text-xl font-bold text-zinc-100">Weekly Check-In</h1>
          </div>
          <p className="mt-1 text-sm text-zinc-500">{formatDate(c.week_start_date)}</p>
          <div className="mt-2">
            {c.status === 'reviewed' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950/50 px-3 py-1 text-xs font-medium text-emerald-400 border border-emerald-900/40">
                <CheckCircle2 className="h-3.5 w-3.5" /> Reviewed by coach
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-950/40 px-3 py-1 text-xs font-medium text-amber-400 border border-amber-900/40">
                <Clock className="h-3.5 w-3.5" /> Awaiting coach review
              </span>
            )}
          </div>
        </div>

        <div className="space-y-5">

          {/* ── Auto-generated stats ──────────────────────────────────── */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
            <SectionHeading>Week Summary</SectionHeading>
            <div className="grid grid-cols-2 gap-2">
              <StatCard
                icon={Scale}
                label="Avg Weight"
                value={c.avg_weight_kg != null ? `${c.avg_weight_kg} kg` : 'N/A'}
              />
              <StatCard
                icon={Flame}
                label="Avg Calories"
                value={c.avg_calories != null ? `${c.avg_calories} kcal` : 'N/A'}
              />
              <StatCard
                icon={Moon}
                label="Avg Sleep"
                value={c.avg_sleep_hours != null ? `${c.avg_sleep_hours} hrs` : 'N/A'}
              />
              <StatCard
                icon={Dumbbell}
                label="Workouts Done"
                value={String(c.total_workouts_completed ?? 0)}
              />
              {c.avg_steps != null && (
                <StatCard
                  icon={Activity}
                  label="Avg Steps"
                  value={c.avg_steps.toLocaleString()}
                />
              )}
            </div>
          </section>

          {/* ── Ratings ───────────────────────────────────────────────── */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
            <SectionHeading>Your Ratings</SectionHeading>
            <div className="space-y-3">
              {[
                { label: 'Nutrition Adherence', value: c.adherence_nutrition },
                { label: 'Training Adherence',  value: c.adherence_training  },
                { label: 'Energy Level',        value: c.energy_level        },
                { label: 'Stress Level',        value: c.stress_level        },
                { label: 'Sleep Quality',       value: c.sleep_quality       },
              ].map(({ label, value }) => (
                <div key={label}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs text-zinc-400">{label}</span>
                  </div>
                  <RatingBar value={value} />
                </div>
              ))}
            </div>
          </section>

          {/* ── Reflection ────────────────────────────────────────────── */}
          {(c.wins || c.struggles || c.questions) && (
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
              <SectionHeading>Reflection</SectionHeading>
              <div className="space-y-4">
                {c.wins && (
                  <div>
                    <p className="mb-1 text-xs font-semibold text-zinc-400">What went well 🏆</p>
                    <p className="whitespace-pre-wrap text-sm text-zinc-300">{c.wins}</p>
                  </div>
                )}
                {c.struggles && (
                  <div>
                    <p className="mb-1 text-xs font-semibold text-zinc-400">What was challenging 🧱</p>
                    <p className="whitespace-pre-wrap text-sm text-zinc-300">{c.struggles}</p>
                  </div>
                )}
                {c.questions && (
                  <div>
                    <p className="mb-1 text-xs font-semibold text-zinc-400">Questions for coach 💬</p>
                    <p className="whitespace-pre-wrap text-sm text-zinc-300">{c.questions}</p>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ── Coach response ────────────────────────────────────────── */}
          {c.coach_response ? (
            <section className="rounded-2xl border border-indigo-900/40 bg-indigo-950/20 p-4">
              <SectionHeading>Coach Response</SectionHeading>
              <div className="flex items-start gap-3">
                <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <p className="whitespace-pre-wrap text-sm text-zinc-300">{c.coach_response}</p>
              </div>
              {c.coach_responded_at && (
                <p className="mt-3 text-[10px] text-zinc-700">
                  Responded {new Date(c.coach_responded_at).toLocaleDateString('en-US', {
                    month: 'short', day: 'numeric', year: 'numeric',
                  })}
                </p>
              )}
            </section>
          ) : (
            <section className="flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/30 p-4">
              <Clock className="h-4 w-4 shrink-0 text-zinc-600" />
              <p className="text-sm text-zinc-600">Your coach hasn't responded yet.</p>
            </section>
          )}

        </div>
      </div>
    </main>
  )
}
