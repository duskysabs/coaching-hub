'use client'

// =============================================================================
// DashboardStats
// Four stat cards at the top of the coach dashboard.
// Accepts server-fetched initial data; live-refreshes via TanStack Query.
// =============================================================================

import { useDashboardStats, DashboardStats } from '@/hooks/use-clients'
import { Users, AlertTriangle, ClipboardList, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'

interface StatCardProps {
  label:     string
  value:     number
  icon:      React.ReactNode
  highlight?: boolean   // true for "Needs Attention" card when > 0
}

function StatCard({ label, value, icon, highlight }: StatCardProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-xl border px-5 py-4 transition-colors',
        highlight && value > 0
          ? 'border-amber-600/40 bg-amber-950/30'
          : 'border-zinc-800 bg-zinc-900',
      )}
    >
      <div
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
          highlight && value > 0 ? 'bg-amber-900/40 text-amber-400' : 'bg-zinc-800 text-zinc-400',
        )}
      >
        {icon}
      </div>
      <div>
        <p
          className={cn(
            'text-2xl font-bold tabular-nums',
            highlight && value > 0 ? 'text-amber-300' : 'text-zinc-100',
          )}
        >
          {value}
        </p>
        <p className="text-xs text-zinc-500">{label}</p>
      </div>
    </div>
  )
}

interface DashboardStatsProps {
  initialData: DashboardStats
}

export function DashboardStatsGrid({ initialData }: DashboardStatsProps) {
  const { data } = useDashboardStats()

  // Use live data when available, fall back to server-fetched initial data
  const stats: DashboardStats = data ?? initialData

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatCard
        label="Active Clients"
        value={stats.total_active_clients}
        icon={<Users className="h-5 w-5" />}
      />
      <StatCard
        label="Needs Attention"
        value={stats.clients_need_attention}
        icon={<AlertTriangle className="h-5 w-5" />}
        highlight
      />
      <StatCard
        label="Pending Check-ins"
        value={stats.pending_checkins}
        icon={<ClipboardList className="h-5 w-5" />}
      />
      <StatCard
        label="Active Programs"
        value={stats.active_programs}
        icon={<Zap className="h-5 w-5" />}
      />
    </div>
  )
}
