'use client'

// =============================================================================
// Coach Programs Page  —  /coach/programs
//
// Lists all the coach's programs with create/archive actions.
// Each card links to the drag-and-drop builder page.
// =============================================================================

import React, { useState, useMemo, useTransition } from 'react'
import Link from 'next/link'
import { format, formatDistanceToNow } from 'date-fns'
import {
  Plus, Calendar, ChevronRight, Archive, Pencil, Loader2,
  AlertTriangle, RefreshCw, LayoutList, XCircle, CheckCircle,
  Users, Trash2,
} from 'lucide-react'
import { useQuery, useQueryClient }  from '@tanstack/react-query'
import { createClient }              from '@/lib/supabase/client'
import { createProgram, deleteProgram } from '@/actions/program.actions'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button }    from '@/components/ui/button'
import { Input }     from '@/components/ui/input'
import { Label }     from '@/components/ui/label'
import { Skeleton }  from '@/components/ui/skeleton'
import { cn }        from '@/lib/utils'
import type { Program } from '@/types'

// =============================================================================
// Hook
// =============================================================================

function usePrograms(includeArchived = false) {
  const supabase = createClient()
  return useQuery<Program[]>({
    queryKey: ['programs', includeArchived],
    queryFn:  async () => {
      let q = supabase
        .from('programs')
        .select('id, name, description, duration_weeks, is_archived, created_at')
        .order('created_at', { ascending: false })
      if (!includeArchived) q = q.eq('is_archived', false)
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return (data ?? []) as Program[]
    },
    staleTime: 1000 * 60 * 5,
  })
}

// =============================================================================
// Archive action (inline — reuses supabase client directly for simplicity)
// =============================================================================

async function archiveProgram(id: string): Promise<{ error: string | null }> {
  // Use supabase client-side directly — coach owns this row
  const supabase = createClient()
  const { error } = await supabase
    .from('programs')
    .update({ is_archived: true, updated_at: new Date().toISOString() })
    .eq('id', id)
  return { error: error?.message ?? null }
}

// =============================================================================
// Create Program Dialog
// =============================================================================

interface CreateProgramDialogProps {
  open:    boolean
  onClose: () => void
}

function CreateProgramDialog({ open, onClose }: CreateProgramDialogProps) {
  const queryClient = useQueryClient()
  const [pending, startTransition] = useTransition()
  const [error, setError]    = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', duration_weeks: '8' })

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setForm(f => ({ ...f, [e.target.name]: e.target.value }))
  }

  React.useEffect(() => {
    if (open) { setError(null); setSuccess(false); setForm({ name: '', description: '', duration_weeks: '8' }) }
  }, [open])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await createProgram({
        name:           form.name,
        description:    form.description || null,
        duration_weeks: Number(form.duration_weeks) || 8,
      })
      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(true)
        queryClient.invalidateQueries({ queryKey: ['programs'] })
        setTimeout(() => { setSuccess(false); onClose() }, 600)
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New Program</DialogTitle>
          <DialogDescription>
            Creates a week/day skeleton ready for the template drag-and-drop builder.
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div className="flex flex-col items-center gap-3 py-10">
            <CheckCircle className="h-10 w-10 text-emerald-400" />
            <p className="text-sm text-zinc-300">Program created! Opening builder…</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="prog-name">Program name *</Label>
              <Input
                id="prog-name"
                name="name"
                required
                value={form.name}
                onChange={handleChange}
                placeholder="e.g. 8-Week Hypertrophy Block"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="prog-desc">Description</Label>
              <Input
                id="prog-desc"
                name="description"
                value={form.description}
                onChange={handleChange}
                placeholder="Brief notes about this program…"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="prog-weeks">Duration (weeks) *</Label>
              <Input
                id="prog-weeks"
                name="duration_weeks"
                type="number"
                required
                min="1"
                max="52"
                value={form.duration_weeks}
                onChange={handleChange}
                className="mt-1 max-w-[120px]"
              />
              <p className="mt-1 text-[11px] text-zinc-600">
                Creates {form.duration_weeks ? Number(form.duration_weeks) * 7 : '—'} day slots
              </p>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-400">
                <XCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={pending || !form.name.trim()}>
                {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}
                Create Program
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// Program Card
// =============================================================================

interface ProgramCardProps {
  program:    Program
  onArchive:  (id: string) => void
  onDelete:   (id: string) => void
  archiving:  boolean
}

function ProgramCard({ program, onArchive, onDelete, archiving }: ProgramCardProps) {
  return (
    <div className="group relative flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 transition-colors hover:border-zinc-700">
      {/* Top row */}
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-zinc-500">
          <LayoutList className="h-5 w-5" />
        </div>
        <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={() => onArchive(program.id)}
            disabled={archiving}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 text-zinc-600 hover:text-amber-400 disabled:opacity-40"
            title="Archive program"
          >
            <Archive className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(program.id)}
            disabled={archiving}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 text-zinc-600 hover:text-red-400 disabled:opacity-40"
            title="Delete permanently"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Name + description */}
      <h3 className="font-semibold text-zinc-100 leading-snug">{program.name}</h3>
      {program.description && (
        <p className="mt-1 text-xs text-zinc-600 line-clamp-2">{program.description}</p>
      )}

      {/* Meta */}
      <div className="mt-3 flex items-center gap-3 text-xs text-zinc-600">
        <span className="flex items-center gap-1">
          <Calendar className="h-3.5 w-3.5" />
          {program.duration_weeks}w
        </span>
        <span>{format(new Date(program.created_at), 'MMM d, yyyy')}</span>
      </div>

      {/* Open builder link */}
      <Link
        href={`/coach/programs/${program.id}`}
        className="mt-4 flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 py-2 text-sm font-medium text-zinc-400 transition-colors hover:border-indigo-500/50 hover:text-indigo-400"
      >
        Open Builder <ChevronRight className="h-4 w-4" />
      </Link>
    </div>
  )
}

// =============================================================================
// Main Page
// =============================================================================

export default function CoachProgramsPage() {
  const queryClient = useQueryClient()
  const [showArchived, setShowArchived] = useState(false)
  const { data: programs = [], isLoading, isError, refetch, isFetching } = usePrograms(showArchived)

  const [createOpen, setCreateOpen]   = useState(false)
  const [archivingId, setArchivingId] = useState<string | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [deletePending, startDelete]  = useTransition()
  const [search, setSearch]           = useState('')

  const filtered = useMemo(() => {
    if (!search) return programs
    const q = search.toLowerCase()
    return programs.filter(p => p.name.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q))
  }, [programs, search])

  async function handleArchive(id: string) {
    setArchivingId(id)
    await archiveProgram(id)
    queryClient.invalidateQueries({ queryKey: ['programs'] })
    setArchivingId(null)
  }

  function handleDelete(id: string) {
    setDeleteConfirmId(id)
  }

  function confirmDelete() {
    if (!deleteConfirmId) return
    const id = deleteConfirmId
    setDeleteConfirmId(null)
    startDelete(async () => {
      await deleteProgram(id)
      queryClient.invalidateQueries({ queryKey: ['programs'] })
    })
  }

  const active   = programs.filter(p => !p.is_archived)
  const archived = programs.filter(p => p.is_archived)

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-6 py-8">

        {/* ── Header ─────────────────────────────────────────────────── */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Programs</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {active.length} active program{active.length !== 1 ? 's' : ''}
              {archived.length > 0 && ` · ${archived.length} archived`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => refetch()}
              disabled={isFetching}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-700 text-zinc-500 transition-colors hover:text-zinc-300 disabled:opacity-40"
            >
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
            </button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Program
            </Button>
          </div>
        </div>

        {/* ── Toolbar ────────────────────────────────────────────────── */}
        <div className="mb-5 flex items-center gap-4">
          <div className="relative max-w-xs flex-1">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input
              type="search"
              placeholder="Search programs…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-500">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={e => setShowArchived(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 text-indigo-600 focus:ring-indigo-500"
            />
            Show archived
          </label>
        </div>

        {/* ── Grid ───────────────────────────────────────────────────── */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-52 rounded-2xl bg-zinc-800" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <AlertTriangle className="mb-4 h-10 w-10 text-red-700" />
            <p className="text-sm text-zinc-400">Failed to load programs</p>
            <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-4">
              Try again
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <LayoutList className="mb-4 h-10 w-10 text-zinc-800" />
            <p className="text-sm font-medium text-zinc-400">
              {search ? 'No programs match your search' : 'No programs yet'}
            </p>
            {!search && (
              <Button size="sm" onClick={() => setCreateOpen(true)} className="mt-4">
                <Plus className="mr-1.5 h-4 w-4" /> Create your first program
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map(p => (
              <ProgramCard
                key={p.id}
                program={p}
                onArchive={handleArchive}
                onDelete={handleDelete}
                archiving={archivingId === p.id}
              />
            ))}
          </div>
        )}

      </div>

      <CreateProgramDialog open={createOpen} onClose={() => setCreateOpen(false)} />

      {/* Delete confirmation dialog */}
      <Dialog open={!!deleteConfirmId} onOpenChange={v => !v && setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete program?</DialogTitle>
            <DialogDescription>
              This permanently removes the program and all its weeks and days. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deletePending}>
              {deletePending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
