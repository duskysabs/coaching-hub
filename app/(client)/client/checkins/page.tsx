// =============================================================================
// Weekly Check-ins Page  —  /client/checkins
// Server Component: auth + role guard.
// Lists all past check-ins; clicking one expands the auto-generated summary.
// A "New Check-in" card at the top prompts submission for the current week.
// =============================================================================

import React             from 'react'
import Link              from 'next/link'
import { redirect }      from 'next/navigation'
import { createClient }  from '@/lib/supabase/server'
import { CheckinSummaryCard } from '@/components/client/checkins/checkin-summary-card'
import { Button }        from '@/components/ui/button'
import { Badge }         from '@/components/ui/badge'
import { ClipboardList, ChevronRight, CheckCircle2, Clock } from 'lucide-react'
import type { WeeklyCheckin } from '@/types'

export const dynamic = 'force-dynamic'

// ---------------------------------------------------------------------------
// Current week helper — week_start_date is the SUNDAY that opens the week.
// Using local calendar date (not UTC) to avoid off-by-one near midnight.
// ---------------------------------------------------------------------------

function isoLocal(d: Date): string {
  const y  = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  return `${y}-${mo}-${da}`
}

function currentWeekStart(): string {
  // Go back to Sunday (getDay() === 0) of the current local week.
  const d = new Date()
  d.setDate(d.getDate() - d.getDay())   // Sunday = day 0
  return isoLocal(d)
}

function formatWeekLabel(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  })
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function CheckinsPage() {
  const supabase   = await createClient()
  const thisWeek   = currentWeekStart()

  // ── Auth + role ────────────────────────────────────────────────────────
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect('/login?next=/client/checkins')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'client') redirect('/coach/dashboard')

  // ── Fetch client row ───────────────────────────────────────────────────
  const { data: clientRow } = await supabase
    .from('clients')
    .select('id')
    .eq('profile_id', user.id)
    .single()

  if (!clientRow) redirect('/login')

  // ── Fetch check-in history ─────────────────────────────────────────────
  const { data: checkins } = await supabase
    .from('weekly_checkins')
    .select('*')
    .eq('client_id', clientRow.id)
    .order('week_start_date', { ascending: false })
    .limit(24)

  const checkinList: WeeklyCheckin[] = (checkins ?? []) as WeeklyCheckin[]

  // Did the client already submit for the current week?
  const thisWeekCheckin = checkinList.find(c => c.week_start_date === thisWeek)

  // Check-ins are only available on Saturdays (day 6)
  const isSaturday = new Date().getDay() === 6

  return (
    <main className="min-h-screen bg-zinc-950">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">

        {/* ── Page header ─────────────────────────────────────────────── */}
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <ClipboardList className="h-6 w-6 text-indigo-400" />
              <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
                Weekly Check-ins
              </h1>
            </div>
            <p className="mt-1 text-sm text-zinc-500">
              Submit your weekly reflection and review your auto-generated summaries.
            </p>
          </div>
          {!thisWeekCheckin && isSaturday && (
            <Button size="sm" asChild>
              <Link href="/client/checkins/new">Submit Check-in</Link>
            </Button>
          )}
        </div>

        {/* ── Current week status banner ───────────────────────────────── */}
        {thisWeekCheckin ? (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-emerald-700/40 bg-emerald-950/30 px-4 py-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
            <div>
              <p className="text-sm font-medium text-emerald-300">
                This week's check-in submitted
              </p>
              <p className="text-xs text-emerald-600">
                Week of {formatWeekLabel(thisWeek)} ·{' '}
                {thisWeekCheckin.status === 'reviewed' ? 'Reviewed by coach' : 'Awaiting coach review'}
              </p>
            </div>
            {thisWeekCheckin.status === 'pending' && (
              <Badge className="ml-auto bg-amber-900/50 text-amber-400 border border-amber-800/40 text-[10px]">
                <Clock className="mr-1 h-3 w-3" />
                Pending
              </Badge>
            )}
          </div>
        ) : (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3">
            <Clock className="h-5 w-5 shrink-0 text-zinc-500" />
            <div>
              <p className="text-sm font-medium text-zinc-300">
                {isSaturday
                  ? `Check-in due for week of ${formatWeekLabel(thisWeek)}`
                  : 'Weekly check-in opens Saturday'}
              </p>
              <p className="text-xs text-zinc-500">
                {isSaturday
                  ? 'Share your wins, struggles, and how the week went.'
                  : 'You can submit your weekly check-in every Saturday.'}
              </p>
            </div>
            {isSaturday && (
              <Button size="sm" variant="outline" asChild className="ml-auto shrink-0">
                <Link href="/client/checkins/new">
                  Submit <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </div>
        )}

        {/* ── Check-in history ─────────────────────────────────────────── */}
        {checkinList.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-zinc-700 py-20 text-center">
            <ClipboardList className="h-10 w-10 text-zinc-700" />
            <p className="text-sm font-medium text-zinc-500">No check-ins yet.</p>
            <p className="text-xs text-zinc-600">
              Submit your first check-in to start tracking your weekly summaries.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {checkinList.map(checkin => (
              <section key={checkin.id}>
                {/* Section header */}
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-zinc-400">
                    Week of {formatWeekLabel(checkin.week_start_date)}
                  </h2>
                  <div className="flex items-center gap-2">
                    {checkin.status === 'reviewed' && checkin.coach_response && (
                      <Badge className="bg-emerald-950/50 text-emerald-500 border border-emerald-900/40 text-[10px]">
                        <CheckCircle2 className="mr-1 h-2.5 w-2.5" />
                        Coach responded
                      </Badge>
                    )}
                    <Link
                      href={`/client/checkins/${checkin.id}`}
                      className="text-xs text-indigo-400 hover:text-indigo-300"
                    >
                      Full review →
                    </Link>
                  </div>
                </div>

                {/* Auto-generated summary card */}
                <CheckinSummaryCard weekStart={checkin.week_start_date} />

                {/* Coach response snippet */}
                {checkin.coach_response && (
                  <div className="mt-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Coach Response
                    </p>
                    <p className="line-clamp-3 text-sm text-zinc-300">
                      {checkin.coach_response}
                    </p>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
