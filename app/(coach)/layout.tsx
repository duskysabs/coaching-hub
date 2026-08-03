'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard,
  Users,
  Dumbbell,
  LayoutTemplate,
  CalendarDays,
  BarChart2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Zap,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

// ---------------------------------------------------------------------------
// Navigation config
// ---------------------------------------------------------------------------

const NAV_ITEMS = [
  { href: '/coach/dashboard',  label: 'Dashboard',        Icon: LayoutDashboard },
  { href: '/coach/clients',    label: 'Client Matrix',    Icon: Users           },
  { href: '/coach/exercises',  label: 'Exercise Library', Icon: Dumbbell        },
  { href: '/coach/templates',  label: 'Template Builder', Icon: LayoutTemplate  },
  { href: '/coach/programs',   label: 'Programs',         Icon: CalendarDays    },
  { href: '/coach/analytics',  label: 'Analytics',        Icon: BarChart2       },
] as const

function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------------------
// Sidebar component
// ---------------------------------------------------------------------------

function CoachSidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean
  onToggle: () => void
}) {
  const pathname = usePathname()
  const router   = useRouter()

  async function signOut() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <aside
      className={cn(
        'relative flex h-full shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-900/70 backdrop-blur-sm',
        'transition-[width] duration-200 ease-in-out',
        collapsed ? 'w-[60px]' : 'w-[220px]',
      )}
    >
      {/* ── Logo ─────────────────────────────────────────────────────────── */}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-zinc-800/80',
          collapsed ? 'justify-center px-0' : 'gap-2.5 px-4',
        )}
      >
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600">
          <Zap className="h-4 w-4 text-white" />
        </div>
        {!collapsed && (
          <span className="truncate text-sm font-bold tracking-tight text-zinc-100">
            Coaching Hub
          </span>
        )}
      </div>

      {/* ── Nav ──────────────────────────────────────────────────────────── */}
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={cn(
                'flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium',
                'transition-colors duration-100',
                collapsed && 'justify-center px-0',
                active
                  ? 'bg-indigo-600/15 text-indigo-400'
                  : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100',
              )}
            >
              <Icon className="h-4.5 w-4.5 shrink-0 h-[18px] w-[18px]" />
              {!collapsed && <span className="truncate">{label}</span>}
            </Link>
          )
        })}
      </nav>

      {/* ── Sign out ─────────────────────────────────────────────────────── */}
      <div className="shrink-0 border-t border-zinc-800/80 px-2 py-3">
        <button
          onClick={signOut}
          title={collapsed ? 'Sign out' : undefined}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-2.5 py-2',
            'text-sm font-medium text-zinc-500 transition-colors',
            'hover:bg-zinc-800/70 hover:text-red-400',
            collapsed && 'justify-center px-0',
          )}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>

      {/* ── Collapse toggle ───────────────────────────────────────────────── */}
      <button
        onClick={onToggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className={cn(
          'absolute -right-3 top-[52px] z-10',
          'flex h-6 w-6 items-center justify-center',
          'rounded-full border border-zinc-700 bg-zinc-800',
          'text-zinc-400 shadow-sm transition-colors hover:bg-zinc-700 hover:text-zinc-100',
        )}
      >
        {collapsed
          ? <ChevronRight className="h-3.5 w-3.5" />
          : <ChevronLeft  className="h-3.5 w-3.5" />}
      </button>
    </aside>
  )
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'coach-sidebar-collapsed'

export default function CoachLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mounted, setMounted]     = useState(false)

  // Hydrate from localStorage after mount to avoid SSR mismatch.
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'true') setCollapsed(true)
    setMounted(true)
  }, [])

  function handleToggle() {
    setCollapsed((prev) => {
      const next = !prev
      localStorage.setItem(STORAGE_KEY, String(next))
      return next
    })
  }

  // Render a neutral-width placeholder on first pass to avoid layout shift.
  if (!mounted) {
    return (
      <div className="flex h-screen w-full overflow-hidden bg-zinc-950">
        <div className="h-full w-[220px] shrink-0 border-r border-zinc-800/80 bg-zinc-900/70" />
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
    )
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-zinc-950">
      <CoachSidebar collapsed={collapsed} onToggle={handleToggle} />
      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  )
}
