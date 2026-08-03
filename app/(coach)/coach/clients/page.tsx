'use client'

// =============================================================================
// Coach Clients Page  —  /coach/clients
//
// Dense data-grid roster with:
//   • Search + status filter
//   • Pagination (25 per page)
//   • Side Sheet for selected client — details + coach notes log
//
// Data: useClientRoster() from @/hooks/use-clients
// Notes: createCoachNote / softDeleteCoachNote from @/actions/client.actions
// =============================================================================

import React, { useState, useMemo, useTransition, useRef, useEffect } from 'react'
import { useRouter }                         from 'next/navigation'
import Link                                  from 'next/link'
import { formatDistanceToNow, format }    from 'date-fns'
import {
  Users, Search, ChevronRight, ChevronLeft, Plus, AlertTriangle,
  Mail, Calendar, Dumbbell, ClipboardCheck, TrendingUp, Pin,
  PinOff, Trash2, Scale, UserPlus, Loader2, CheckCircle, XCircle,
  RefreshCw, FileText,
} from 'lucide-react'
import { useQuery, useQueryClient }          from '@tanstack/react-query'
import { createClient }                      from '@/lib/supabase/client'
import { useClientRoster }                   from '@/hooks/use-clients'
import { createCoachNote, softDeleteCoachNote } from '@/actions/client.actions'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button }    from '@/components/ui/button'
import { Input }     from '@/components/ui/input'
import { Badge }     from '@/components/ui/badge'
import { Skeleton }  from '@/components/ui/skeleton'
import { Textarea }  from '@/components/ui/textarea'
import { Label }     from '@/components/ui/label'
import { cn }        from '@/lib/utils'
import type { CoachNote } from '@/types'

// =============================================================================
// Types
// =============================================================================

type RosterRow = {
  id:                     string
  status:                 string
  goal:                   string | null
  compliance_score:       number
  compliance_streak_days: number
  current_weight_kg:      number | null
  created_at:             string
  profiles:               {
    id:         string
    full_name:  string | null
    email:      string
    avatar_url: string | null
  } | null
}

// =============================================================================
// Constants
// =============================================================================

const PAGE_SIZE = 25

// =============================================================================
// Avatar
// =============================================================================

function Avatar({ name, url, size = 36 }: { name: string | null; url: string | null; size?: number }) {
  const initials = (name ?? '?')
    .split(' ')
    .slice(0, 2)
    .map(w => w[0] ?? '')
    .join('')
    .toUpperCase()

  if (url) {
    return (
      <img
        src={url}
        alt={name ?? 'avatar'}
        width={size}
        height={size}
        className="rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-indigo-900/50 text-indigo-300 font-semibold"
      style={{ width: size, height: size, fontSize: size * 0.35 }}
    >
      {initials}
    </div>
  )
}

// =============================================================================
// Compliance bar
// =============================================================================

function CompliancePill({ score }: { score: number }) {
  const colour =
    score >= 80 ? 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40' :
    score >= 60 ? 'text-amber-400   bg-amber-950/40   border-amber-800/40' :
                  'text-rose-400    bg-rose-950/40     border-rose-800/40'

  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums', colour)}>
      {score}%
    </span>
  )
}

// =============================================================================
// Coach Notes Sheet panel
// =============================================================================

interface CoachNotesProps {
  clientId:   string
  clientName: string | null
}

function useCoachNotes(clientId: string) {
  const supabase = createClient()
  return useQuery<CoachNote[]>({
    queryKey: ['coach-notes', clientId],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('coach_notes')
        .select('*')
        .eq('client_id', clientId)
        .is('deleted_at', null)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw new Error(error.message)
      return (data ?? []) as CoachNote[]
    },
    enabled:   !!clientId,
    staleTime: 1000 * 60,
  })
}

function CoachNotesPanel({ clientId, clientName }: CoachNotesProps) {
  const queryClient  = useQueryClient()
  const { data: notes = [], isLoading, isError } = useCoachNotes(clientId)
  const [draft, setDraft]   = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const [saving, setSaving] = useTransition()
  const [error, setError]   = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    setError(null)
    setSaving(async () => {
      const result = await createCoachNote({ client_id: clientId, content: draft.trim(), is_pinned: isPinned })
      if (result.error) {
        setError(result.error)
      } else {
        setDraft('')
        setIsPinned(false)
        queryClient.invalidateQueries({ queryKey: ['coach-notes', clientId] })
      }
    })
  }

  async function handleDelete(noteId: string) {
    await softDeleteCoachNote(noteId)
    queryClient.invalidateQueries({ queryKey: ['coach-notes', clientId] })
  }

  return (
    <div className="flex h-full flex-col">
      {/* Add note form */}
      <form onSubmit={handleSubmit} className="border-b border-zinc-800 p-4">
        <Label className="mb-1.5 block text-xs font-medium text-zinc-500">New note about {clientName ?? 'client'}</Label>
        <Textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="Write a note…"
          rows={3}
          className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        {error && <p className="mt-1 text-xs text-rose-400">{error}</p>}
        <div className="mt-2 flex items-center justify-between">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-500">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={e => setIsPinned(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 text-indigo-600 focus:ring-indigo-500"
            />
            Pin to top
          </label>
          <Button type="submit" size="sm" disabled={!draft.trim() || saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Save note
          </Button>
        </div>
      </form>

      {/* Notes list */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {isLoading && (
          <div className="space-y-2">
            {[0, 1, 2].map(i => <Skeleton key={i} className="h-20 w-full rounded-xl bg-zinc-800" />)}
          </div>
        )}
        {isError && (
          <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-3 text-sm text-red-400">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Failed to load notes.
          </div>
        )}
        {!isLoading && !isError && notes.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <FileText className="mb-3 h-8 w-8 text-zinc-800" />
            <p className="text-sm text-zinc-500">No notes yet</p>
            <p className="mt-1 text-xs text-zinc-700">Add a note above to keep track</p>
          </div>
        )}
        {notes.map(note => (
          <div
            key={note.id}
            className={cn(
              'group rounded-xl border p-3',
              note.is_pinned
                ? 'border-indigo-800/50 bg-indigo-950/20'
                : 'border-zinc-800 bg-zinc-900/40',
            )}
          >
            {note.is_pinned && (
              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-500">
                <Pin className="h-3 w-3" /> Pinned
              </div>
            )}
            <p className="text-sm leading-relaxed text-zinc-200 whitespace-pre-wrap">{note.content}</p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[10px] text-zinc-700">
                {formatDistanceToNow(new Date(note.created_at), { addSuffix: true })}
              </span>
              <button
                type="button"
                onClick={() => handleDelete(note.id)}
                className="flex items-center gap-1 text-[11px] text-zinc-700 opacity-0 transition-opacity group-hover:opacity-100 hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" /> Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// =============================================================================
// Main Page
// =============================================================================

export default function CoachClientsPage() {
  const { data: rawClients = [], isLoading, isError, refetch, isFetching } = useClientRoster()
  const queryClient = useQueryClient()
  const router = useRouter()

  // UI state
  const [search, setSearch]       = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active')
  const [page, setPage]           = useState(1)
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const clients = rawClients as unknown as RosterRow[]

  // Filter + search
  const filtered = useMemo(() => {
    return clients.filter(c => {
      const matchStatus = statusFilter === 'all' ? true : c.status === statusFilter
      if (!matchStatus) return false
      if (!search) return true
      const q = search.toLowerCase()
      return (
        c.profiles?.full_name?.toLowerCase().includes(q) ||
        c.profiles?.email?.toLowerCase().includes(q) ||
        false
      )
    })
  }, [clients, search, statusFilter])

  // Pagination
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page])

  const selectedClient = clients.find(c => c.id === selectedClientId) ?? null

  function openSheet(clientId: string) {
    setSelectedClientId(clientId)
    setSheetOpen(true)
  }

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value)
    setPage(1)
  }

  function handleStatusFilter(s: typeof statusFilter) {
    setStatusFilter(s)
    setPage(1)
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-6 py-8">

        {/* ── Header ─────────────────────────────────────────────────── */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Clients</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {clients.length} client{clients.length !== 1 ? 's' : ''} in your roster
            </p>
          </div>
          <Button asChild>
            <Link href="/coach/clients/new">
              <UserPlus className="mr-1.5 h-4 w-4" /> New Client
            </Link>
          </Button>
        </div>

        {/* ── Toolbar ────────────────────────────────────────────────── */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Search */}
          <div className="relative max-w-xs flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              placeholder="Search by name or email…"
              value={search}
              onChange={handleSearchChange}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Status filter */}
          <div className="flex items-center gap-1.5">
            {(['all', 'active', 'inactive'] as const).map(s => (
              <button
                key={s}
                onClick={() => handleStatusFilter(s)}
                className={cn(
                  'rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition-colors',
                  statusFilter === s
                    ? 'border-indigo-500/60 bg-indigo-600/10 text-indigo-300'
                    : 'border-zinc-700 text-zinc-500 hover:border-zinc-600 hover:text-zinc-300',
                )}
              >
                {s}
              </button>
            ))}
            <button
              onClick={() => { queryClient.invalidateQueries({ queryKey: ['client-roster'] }); refetch() }}
              disabled={isFetching}
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-700 text-zinc-600 hover:text-zinc-300 disabled:opacity-40"
              aria-label="Refresh roster"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
            </button>
          </div>
        </div>

        {/* ── Table ──────────────────────────────────────────────────── */}
        <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
          {isLoading ? (
            <div className="space-y-0">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="flex items-center gap-4 border-b border-zinc-800/60 px-5 py-3.5">
                  <Skeleton className="h-9 w-9 rounded-full bg-zinc-800" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-32 rounded bg-zinc-800" />
                    <Skeleton className="h-3 w-24 rounded bg-zinc-800" />
                  </div>
                  <Skeleton className="h-5 w-12 rounded-full bg-zinc-800" />
                  <Skeleton className="h-5 w-16 rounded bg-zinc-800" />
                  <Skeleton className="h-5 w-20 rounded bg-zinc-800" />
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <AlertTriangle className="mb-4 h-10 w-10 text-red-700" />
              <p className="text-sm font-medium text-zinc-400">Failed to load client roster</p>
              <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-4">
                Try again
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Users className="mb-4 h-10 w-10 text-zinc-800" />
              <p className="text-sm font-medium text-zinc-400">
                {search ? 'No clients match your search' : 'No clients yet'}
              </p>
              {!search && (
                <Button size="sm" asChild className="mt-4">
                  <Link href="/coach/clients/new">
                    <UserPlus className="mr-1.5 h-4 w-4" /> Invite your first client
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Table head */}
              <div className="grid grid-cols-[minmax(200px,1fr)_120px_110px_130px_130px_40px] border-b border-zinc-800 px-5 py-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">Client</span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">Weight</span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">Compliance</span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">Streak</span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">Joined</span>
                <span />
              </div>

              {/* Rows */}
              {paginated.map(client => (
                <div
                  key={client.id}
                  className="group grid cursor-pointer grid-cols-[minmax(200px,1fr)_120px_110px_130px_130px_40px] items-center border-b border-zinc-800/60 px-5 py-3.5 transition-colors hover:bg-zinc-900/60"
                  onClick={() => router.push(`/coach/clients/${client.id}`)}
                >
                  {/* Name + email */}
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={client.profiles?.full_name ?? null}
                      url={client.profiles?.avatar_url ?? null}
                      size={36}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-100">
                        {client.profiles?.full_name ?? 'Unknown'}
                      </p>
                      <p className="truncate text-[11px] text-zinc-600">{client.profiles?.email}</p>
                    </div>
                  </div>

                  {/* Weight */}
                  <div className="flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5 text-zinc-700" />
                    <span className="text-sm tabular-nums text-zinc-400">
                      {client.current_weight_kg != null ? `${client.current_weight_kg} kg` : '—'}
                    </span>
                  </div>

                  {/* Compliance */}
                  <CompliancePill score={client.compliance_score} />

                  {/* Streak */}
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5 text-zinc-700" />
                    <span className="text-sm tabular-nums text-zinc-400">
                      {client.compliance_streak_days}d streak
                    </span>
                  </div>

                  {/* Joined */}
                  <span className="text-sm text-zinc-600">
                    {format(new Date(client.created_at), 'MMM d, yyyy')}
                  </span>

                  {/* Arrow */}
                  <ChevronRight className="h-4 w-4 text-zinc-700 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              ))}
            </>
          )}
        </div>

        {/* ── Pagination ─────────────────────────────────────────────── */}
        {!isLoading && !isError && filtered.length > PAGE_SIZE && (
          <div className="mt-4 flex items-center justify-between text-sm text-zinc-500">
            <span>
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} clients
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 text-zinc-500 hover:text-zinc-300 disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="tabular-nums">
                Page {page} / {pageCount}
              </span>
              <button
                onClick={() => setPage(p => Math.min(pageCount, p + 1))}
                disabled={page === pageCount}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 text-zinc-500 hover:text-zinc-300 disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Client detail Sheet ─────────────────────────────────────── */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="flex w-full max-w-md flex-col gap-0 border-zinc-800 bg-zinc-950 p-0 sm:max-w-lg"
        >
          {selectedClient ? (
            <>
              {/* Sheet header */}
              <SheetHeader className="border-b border-zinc-800 px-6 py-5">
                <div className="flex items-center gap-4">
                  <Avatar
                    name={selectedClient.profiles?.full_name ?? null}
                    url={selectedClient.profiles?.avatar_url ?? null}
                    size={48}
                  />
                  <div>
                    <SheetTitle className="text-base font-semibold text-zinc-100">
                      {selectedClient.profiles?.full_name ?? 'Unknown Client'}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-zinc-500 mt-0.5">
                      {selectedClient.profiles?.email}
                    </SheetDescription>
                  </div>
                </div>

                {/* Quick stats */}
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-center">
                    <p className="text-lg font-bold tabular-nums text-zinc-100">
                      {selectedClient.current_weight_kg != null ? `${selectedClient.current_weight_kg}` : '—'}
                    </p>
                    <p className="text-[10px] text-zinc-600">kg</p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-center">
                    <p className="text-lg font-bold tabular-nums text-zinc-100">
                      {selectedClient.compliance_score}%
                    </p>
                    <p className="text-[10px] text-zinc-600">compliance</p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-center">
                    <p className="text-lg font-bold tabular-nums text-zinc-100">
                      {selectedClient.compliance_streak_days}
                    </p>
                    <p className="text-[10px] text-zinc-600">day streak</p>
                  </div>
                </div>

                {selectedClient.goal && (
                  <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900/30 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-600">Goal</p>
                    <p className="mt-0.5 text-sm text-zinc-300">{selectedClient.goal}</p>
                  </div>
                )}
              </SheetHeader>

              {/* Coach notes */}
              <div className="flex-1 overflow-hidden">
                <div className="border-b border-zinc-800 px-6 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Coach Notes</p>
                </div>
                <div className="h-full overflow-y-auto">
                  <CoachNotesPanel
                    clientId={selectedClient.id}
                    clientName={selectedClient.profiles?.full_name ?? null}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-zinc-600" />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
