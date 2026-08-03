'use client'

// =============================================================================
// NotificationCenter
// Bell-icon dropdown listing the coach's recent notifications with
// unread badge, mark-as-read, and mark-all-read actions.
// Pulls from the notifications table; polls every 60 seconds.
// =============================================================================

import React, { useRef, useState, useEffect } from 'react'
import { formatDistanceToNow }                from 'date-fns'
import {
  Bell, Check, CheckCheck, Trophy, ClipboardCheck,
  Calendar, Zap, AlertTriangle, ClipboardList, Dumbbell, X,
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createClient }                          from '@/lib/supabase/client'
import { Badge }                                 from '@/components/ui/badge'
import { Skeleton }                              from '@/components/ui/skeleton'
import { cn }                                    from '@/lib/utils'
import type { Notification, NotificationType }   from '@/types'

// =============================================================================
// Constants
// =============================================================================

const NOTIF_ICON: Record<NotificationType, React.ReactNode> = {
  new_pr:             <Trophy         className="h-4 w-4 text-amber-400" />,
  checkin_submitted:  <ClipboardCheck className="h-4 w-4 text-indigo-400" />,
  checkin_reviewed:   <Check          className="h-4 w-4 text-emerald-400" />,
  program_assigned:   <Calendar       className="h-4 w-4 text-violet-400" />,
  milestone_reached:  <Zap            className="h-4 w-4 text-cyan-400" />,
  compliance_alert:   <AlertTriangle  className="h-4 w-4 text-rose-400" />,
  coach_note_added:   <ClipboardList  className="h-4 w-4 text-zinc-400" />,
  workout_completed:  <Dumbbell       className="h-4 w-4 text-emerald-400" />,
}

// =============================================================================
// Hooks
// =============================================================================

function useNotifications() {
  const supabase = createClient()
  return useQuery<Notification[]>({
    queryKey: ['notifications'],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30)
      if (error) throw new Error(error.message)
      return (data ?? []) as Notification[]
    },
    staleTime:       1000 * 60,
    refetchInterval: 1000 * 60,
  })
}

function useMarkRead() {
  const queryClient = useQueryClient()
  const supabase    = createClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

function useMarkAllRead() {
  const queryClient = useQueryClient()
  const supabase    = createClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('is_read', false)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

// =============================================================================
// Component
// =============================================================================

export function NotificationCenter() {
  const [open, setOpen]   = useState(false)
  const panelRef          = useRef<HTMLDivElement>(null)
  const { data: notifications = [], isLoading, isError } = useNotifications()
  const markRead    = useMarkRead()
  const markAllRead = useMarkAllRead()

  const unread = notifications.filter(n => !n.is_read)
  const unreadCount = unread.length

  // Close dropdown on outside click
  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [])

  // Close on Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div ref={panelRef} className="relative">
      {/* ── Bell button ─────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={cn(
          'relative flex h-9 w-9 items-center justify-center rounded-lg border transition-colors',
          open
            ? 'border-indigo-500/60 bg-indigo-600/10 text-indigo-400'
            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200',
        )}
        aria-label={`Notifications${unreadCount > 0 ? ` — ${unreadCount} unread` : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[9px] font-bold leading-none text-white"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* ── Dropdown panel ──────────────────────────────────────────── */}
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 top-11 z-50 w-96 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl shadow-black/60"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-zinc-500" />
              <span className="text-sm font-semibold text-zinc-100">Notifications</span>
              {unreadCount > 0 && (
                <Badge className="h-5 border-rose-800/40 bg-rose-950/40 px-1.5 text-[10px] text-rose-400">
                  {unreadCount} new
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllRead.mutate()}
                  disabled={markAllRead.isPending}
                  className="flex items-center gap-1 text-[11px] text-zinc-500 transition-colors hover:text-zinc-300 disabled:opacity-40"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-zinc-600 transition-colors hover:text-zinc-400"
                aria-label="Close notifications"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="max-h-[28rem] overflow-y-auto">
            {isLoading && (
              <div className="space-y-1 p-2">
                {[0, 1, 2, 3].map(i => (
                  <Skeleton key={i} className="h-14 w-full rounded-xl bg-zinc-800/50" />
                ))}
              </div>
            )}

            {isError && (
              <div className="flex items-center gap-2 px-4 py-4 text-sm text-rose-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Failed to load notifications.
              </div>
            )}

            {!isLoading && !isError && notifications.length === 0 && (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <Bell className="mb-3 h-8 w-8 text-zinc-800" />
                <p className="text-sm font-medium text-zinc-500">No notifications</p>
                <p className="mt-1 text-xs text-zinc-700">You're all caught up!</p>
              </div>
            )}

            {!isLoading && !isError && notifications.map(n => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.is_read) markRead.mutate(n.id)
                }}
                className={cn(
                  'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors',
                  n.is_read
                    ? 'hover:bg-zinc-900/40'
                    : 'bg-indigo-950/20 hover:bg-indigo-950/30',
                )}
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900">
                  {NOTIF_ICON[n.type as NotificationType] ?? <Bell className="h-3.5 w-3.5 text-zinc-500" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className={cn(
                    'text-sm leading-snug',
                    n.is_read ? 'text-zinc-400' : 'font-medium text-zinc-100',
                  )}>
                    {n.title}
                  </p>
                  {n.body && (
                    <p className="mt-0.5 truncate text-xs text-zinc-600">{n.body}</p>
                  )}
                  <p className="mt-1 text-[10px] text-zinc-700">
                    {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                  </p>
                </div>
                {!n.is_read && (
                  <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
