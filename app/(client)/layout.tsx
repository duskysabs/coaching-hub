'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, Dumbbell, PlusCircle, TrendingUp, ClipboardCheck } from 'lucide-react'

// ---------------------------------------------------------------------------
// Navigation config
// ---------------------------------------------------------------------------

const NAV_ITEMS = [
  {
    href:  '/client/dashboard',
    label: 'Home',
    Icon:  Home,
    fab:   false,
  },
  {
    href:  '/client/workouts/tracker',
    label: 'Workouts',
    Icon:  Dumbbell,
    fab:   false,
  },
  {
    href:  '/client/metrics',
    label: 'Log',
    Icon:  PlusCircle,
    fab:   true,
  },
  {
    href:  '/client/progress',
    label: 'Progress',
    Icon:  TrendingUp,
    fab:   false,
  },
  {
    href:  '/client/checkins',
    label: 'Check-in',
    Icon:  ClipboardCheck,
    fab:   false,
  },
] as const

function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------------------
// Bottom navigation bar
// ---------------------------------------------------------------------------

function ClientBottomNav() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Main navigation"
      className={cn(
        'fixed bottom-0 left-0 right-0 z-50',
        'flex h-16 items-center justify-around',
        'border-t border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md',
        // iPhone home-bar clearance
        'pb-[env(safe-area-inset-bottom,0px)]',
      )}
    >
      {NAV_ITEMS.map(({ href, label, Icon, fab }) => {
        // For non-FAB items, active when the pathname exactly matches or is
        // a child of this nav item's href.
        const active =
          !fab && (pathname === href || pathname.startsWith(`${href}/`))

        if (fab) {
          return (
            <Link
              key={`${href}-${label}`}
              href={href}
              aria-label={label}
              className={cn(
                'relative -translate-y-4',
                'flex h-12 w-12 items-center justify-center',
                'rounded-full bg-indigo-600',
                'ring-4 ring-zinc-950',
                'shadow-lg shadow-indigo-500/30',
                'transition-transform active:scale-95',
                // Active state for FAB
                pathname === href || pathname.startsWith(`${href}/`)
                  ? 'bg-indigo-500'
                  : 'bg-indigo-600 hover:bg-indigo-500',
              )}
            >
              <Icon className="h-5 w-5 text-white" />
              <span className="sr-only">{label}</span>
            </Link>
          )
        }

        return (
          <Link
            key={`${href}-${label}`}
            href={href}
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-0.5 py-2',
              'text-xs font-medium transition-colors',
              active ? 'text-indigo-400' : 'text-zinc-500 hover:text-zinc-300',
            )}
          >
            <Icon
              className={cn(
                'h-5 w-5 transition-colors',
                active ? 'text-indigo-400' : 'text-zinc-500',
              )}
            />
            <span>{label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-zinc-950">
      {/* Page content — padded at the bottom so it clears the nav bar */}
      <main className="flex-1 pb-20 pb-[calc(80px+env(safe-area-inset-bottom,0px))]">
        {children}
      </main>
      <ClientBottomNav />
    </div>
  )
}
