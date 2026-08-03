// =============================================================================
// Coach Dashboard Page  —  /coach/dashboard
//
// Server Component.  Data is fetched server-side for instant first paint
// and passed as initialData to the two interactive client components.
// The client components then use TanStack Query for live 5-minute refreshes.
//
// ISR revalidation: 60 seconds — so the server shell stays reasonably fresh
// without hammering the DB on every request.
// =============================================================================

import { redirect }              from 'next/navigation'
import Link                      from 'next/link'
import { createClient }          from '@/lib/supabase/server'
import { DashboardStatsGrid }    from '@/components/coach/dashboard/dashboard-stats'
import { AttentionTable }        from '@/components/coach/dashboard/attention-table'
import { NotificationCenter }    from '@/components/coach/dashboard/notification-center'
import type { AttentionFlagRow, DashboardStats } from '@/hooks/use-clients'
import { Users, LayoutList, Plus } from 'lucide-react'
import { Button }                from '@/components/ui/button'

export const revalidate = 60

export default async function CoachDashboardPage() {
  const supabase = await createClient()

  // ── Auth + role ───────────────────────────────────────────────────────────
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect('/login?next=/coach/dashboard')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'coach') redirect('/client/checkins')

  // ── Fetch attention flags (server-side for initial data) ──────────────────
  const { data: flagsRaw } = await supabase.rpc('get_attention_flags_for_coach')
  const initialFlags: AttentionFlagRow[] = (flagsRaw ?? []) as AttentionFlagRow[]

  // ── Fetch dashboard stats (server-side for initial data) ──────────────────
  const { data: statsRaw } = await supabase.rpc('get_coach_dashboard_stats')
  const statsRow = Array.isArray(statsRaw) ? statsRaw[0] : statsRaw

  const initialStats: DashboardStats = {
    total_active_clients:   Number(statsRow?.total_active_clients   ?? 0),
    clients_need_attention: Number(statsRow?.clients_need_attention ?? 0),
    pending_checkins:       Number(statsRow?.pending_checkins        ?? 0),
    active_programs:        Number(statsRow?.active_programs         ?? 0),
  }

  const firstName = profile?.full_name?.split(' ')[0] ?? 'Coach'

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">

        {/* ── Page header ───────────────────────────────────────────────── */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
              Good {getGreeting()}, {firstName} 👋
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Here's what needs your attention today.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/coach/clients">
                <Users className="mr-1.5 h-4 w-4" />
                All Clients
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/coach/programs">
                <LayoutList className="mr-1.5 h-4 w-4" />
                Programs
              </Link>
            </Button>
            <NotificationCenter />
            <Button size="sm" asChild>
              <Link href="/coach/clients/new">
                <Plus className="mr-1.5 h-4 w-4" />
                New Client
              </Link>
            </Button>
          </div>
        </div>

        {/* ── Stats grid ────────────────────────────────────────────────── */}
        <section className="mb-8">
          <DashboardStatsGrid initialData={initialStats} />
        </section>

        {/* ── Needs Attention table ─────────────────────────────────────── */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-200">Client Overview</h2>
            {initialStats.clients_need_attention > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-900/30 px-3 py-0.5 text-xs font-medium text-amber-400 border border-amber-800/40">
                {initialStats.clients_need_attention} need attention
              </span>
            )}
          </div>

          <AttentionTable initialData={initialFlags} />
        </section>

      </div>
    </main>
  )
}

// ---------------------------------------------------------------------------
// Greeting helper
// ---------------------------------------------------------------------------

function getGreeting(): string {
  const h = new Date().getHours()
  if (h < 12) return 'morning'
  if (h < 17) return 'afternoon'
  return 'evening'
}
