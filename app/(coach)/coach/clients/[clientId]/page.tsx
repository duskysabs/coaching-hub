'use client'

// =============================================================================
// Client Detail Page  —  /coach/clients/[clientId]
//
// Full client profile for coaches. Shows:
//   • Profile header + key metrics
//   • Assign Program panel — select program + start date → creates snapshot
//   • Active program status + timeline progress
//   • Recent workouts log
//   • Check-in history
//   • Coach notes (inline)
// =============================================================================

import React, { useState, useTransition, useMemo } from 'react'
import { useParams, useRouter }                     from 'next/navigation'
import Link                                         from 'next/link'
import { format, formatDistanceToNow, addWeeks }    from 'date-fns'
import {
  ChevronLeft, Scale, TrendingUp, ClipboardCheck, Dumbbell,
  Calendar, Plus, Loader2, AlertTriangle, CheckCircle, XCircle,
  FileText, Trash2, Pin, RefreshCw, LayoutList, User, Target,
  Activity, ChevronRight,
} from 'lucide-react'
import { useQuery, useQueryClient }                 from '@tanstack/react-query'
import { createClient }                             from '@/lib/supabase/client'
import { assignProgramToClient, removeAssignedProgram, refreshProgramSnapshot } from '@/actions/program.actions'
import { createCoachNote, softDeleteCoachNote }     from '@/actions/client.actions'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button }    from '@/components/ui/button'
import { Input }     from '@/components/ui/input'
import { Label }     from '@/components/ui/label'
import { Skeleton }  from '@/components/ui/skeleton'
import { Badge }     from '@/components/ui/badge'
import { Textarea }  from '@/components/ui/textarea'
import { cn }        from '@/lib/utils'
import type { CoachNote, Program, AssignedProgram } from '@/types'

// =============================================================================
// Hooks
// =============================================================================

function useClientDetail(clientId: string) {
  const supabase = createClient()
  return useQuery({
    queryKey: ['client-detail', clientId],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('clients')
        .select(`
          id, status, goal, compliance_score, compliance_streak_days,
          current_weight_kg, current_body_fat_pct, onboarding_completed_at,
          created_at,
          profiles!clients_profile_id_fkey (
            id, full_name, email, avatar_url
          )
        `)
        .eq('id', clientId)
        .single()
      if (error) throw new Error(error.message)
      return data
    },
    enabled: !!clientId,
    staleTime: 1000 * 60,
  })
}

function useClientPrograms(clientId: string) {
  const supabase = createClient()
  return useQuery({
    queryKey: ['client-programs', clientId],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('assigned_programs')
        .select('id, status, start_date, end_date, current_week, current_day, notes, created_at, programs(id, name, duration_weeks)')
        .eq('client_id', clientId)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
      if (error) throw new Error(error.message)
      return data ?? []
    },
    enabled: !!clientId,
    staleTime: 1000 * 60,
  })
}

function useCoachPrograms() {
  const supabase = createClient()
  return useQuery<Program[]>({
    queryKey: ['programs', false],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('programs')
        .select('id, name, description, duration_weeks, is_archived, created_at')
        .eq('is_archived', false)
        .order('name')
      if (error) throw new Error(error.message)
      return (data ?? []) as Program[]
    },
    staleTime: 1000 * 60 * 5,
  })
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
    enabled: !!clientId,
    staleTime: 1000 * 60,
  })
}

function useRecentWorkouts(clientId: string) {
  const supabase = createClient()
  return useQuery({
    queryKey: ['client-workouts', clientId],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('id, name, started_at, completed_at, duration_seconds, total_volume_kg, rating')
        .eq('client_id', clientId)
        .not('completed_at', 'is', null)
        .order('completed_at', { ascending: false })
        .limit(5)
      if (error) throw new Error(error.message)
      return data ?? []
    },
    enabled: !!clientId,
    staleTime: 1000 * 60 * 2,
  })
}

function useRecentCheckins(clientId: string) {
  const supabase = createClient()
  return useQuery({
    queryKey: ['client-checkins', clientId],
    queryFn:  async () => {
      const { data, error } = await supabase
        .from('weekly_checkins')
        .select('*')
        .eq('client_id', clientId)
        .order('week_start_date', { ascending: false })
        .limit(20)
      if (error) throw new Error(error.message)
      return data ?? []
    },
    enabled: !!clientId,
    staleTime: 1000 * 60 * 2,
  })
}

// =============================================================================
// Assign Program Dialog
// =============================================================================

interface AssignProgramDialogProps {
  open:     boolean
  onClose:  () => void
  clientId: string
}

function AssignProgramDialog({ open, onClose, clientId }: AssignProgramDialogProps) {
  const queryClient = useQueryClient()
  const { data: programs = [] } = useCoachPrograms()
  const [pending, startTransition] = useTransition()
  const [error, setError]    = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [form, setForm] = useState({
    program_id: '',
    start_date: new Date().toISOString().split('T')[0],
    notes:      '',
  })

  React.useEffect(() => {
    if (open) { setError(null); setSuccess(false); setForm({ program_id: '', start_date: new Date().toISOString().split('T')[0], notes: '' }) }
  }, [open])

  const selectedProgram = programs.find(p => p.id === form.program_id)
  const endDate = selectedProgram
    ? addWeeks(new Date(form.start_date), selectedProgram.duration_weeks).toISOString().split('T')[0]
    : null

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.program_id) { setError('Please select a program.'); return }
    setError(null)
    startTransition(async () => {
      const result = await assignProgramToClient({
        program_id: form.program_id,
        client_id:  clientId,
        start_date: form.start_date,
        notes:      form.notes || null,
      })
      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(true)
        queryClient.invalidateQueries({ queryKey: ['client-programs', clientId] })
        setTimeout(() => { setSuccess(false); onClose() }, 900)
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Assign Program</DialogTitle>
          <DialogDescription>
            A snapshot of the program will be taken at assignment — future edits to the master won't affect this client.
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <CheckCircle className="h-10 w-10 text-emerald-400" />
            <p className="text-sm text-zinc-300">Program assigned!</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="program_id">Program *</Label>
              <select
                id="program_id"
                value={form.program_id}
                onChange={e => setForm(f => ({ ...f, program_id: e.target.value }))}
                required
                className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">Select a program…</option>
                {programs.map(p => (
                  <option key={p.id} value={p.id}>{p.name} ({p.duration_weeks}w)</option>
                ))}
              </select>
              {programs.length === 0 && (
                <p className="mt-1 text-xs text-zinc-600">
                  No programs yet —{' '}
                  <Link href="/coach/programs" className="text-indigo-400 hover:underline">create one first</Link>.
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="start_date">Start date *</Label>
              <Input
                id="start_date"
                type="date"
                value={form.start_date}
                onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))}
                required
                className="mt-1.5"
              />
              {endDate && (
                <p className="mt-1 text-xs text-zinc-600">
                  Ends approx. {format(new Date(endDate), 'MMM d, yyyy')}
                  {' '}({selectedProgram?.duration_weeks}w)
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="assign-notes">Notes for client</Label>
              <Textarea
                id="assign-notes"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Any specific instructions or goals…"
                rows={2}
                className="mt-1.5 w-full resize-none rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-400">
                <XCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={pending || !form.program_id}>
                {pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                Assign Program
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// Section card wrapper
// =============================================================================

function Section({ title, icon, children, action }: {
  title:    string
  icon:     React.ReactNode
  children: React.ReactNode
  action?:  React.ReactNode
}) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40">
      <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
        <div className="flex items-center gap-2">
          <span className="text-zinc-500">{icon}</span>
          <h3 className="text-sm font-semibold text-zinc-200">{title}</h3>
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}

// =============================================================================
// Main Page
// =============================================================================

export default function ClientDetailPage() {
  const params   = useParams<{ clientId: string }>()
  const clientId = params.clientId
  const queryClient = useQueryClient()

  const { data: client, isLoading: clientLoading, isError: clientError } = useClientDetail(clientId)
  const { data: programs = [], isLoading: programsLoading }               = useClientPrograms(clientId)
  const { data: workouts = [], isLoading: workoutsLoading }               = useRecentWorkouts(clientId)
  const { data: checkins = [], isLoading: checkinsLoading }               = useRecentCheckins(clientId)
  const { data: notes    = [], isLoading: notesLoading }                  = useCoachNotes(clientId)

  const [assignOpen, setAssignOpen]         = useState(false)
  const [noteText,   setNoteText]           = useState('')
  const [notePinned, setNotePinned]         = useState(false)
  const [savingNote, startNote]             = useTransition()
  const [selectedCheckin, setSelectedCheckin] = useState<(typeof checkins)[0] | null>(null)
  const [responseText,  setResponseText]    = useState('')
  const [savingResponse, setSavingResponse] = useState(false)
  const [responseError, setResponseError]   = useState<string | null>(null)
  const [removingProgram, setRemovingProgram]       = useState<string | null>(null)
  const [refreshingProgram, setRefreshingProgram]   = useState<string | null>(null)
  const [programActionError, setProgramActionError] = useState<string | null>(null)

  const activeProgram = useMemo(
    () => programs.find(p => p.status === 'active') ?? programs[0] ?? null,
    [programs],
  )

  const profile = (client as any)?.profiles as { full_name: string | null; email: string; avatar_url: string | null } | null

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault()
    if (!noteText.trim()) return
    startNote(async () => {
      await createCoachNote({ client_id: clientId, content: noteText.trim(), is_pinned: notePinned })
      setNoteText('')
      setNotePinned(false)
      queryClient.invalidateQueries({ queryKey: ['coach-notes', clientId] })
    })
  }

  async function handleDeleteNote(noteId: string) {
    await softDeleteCoachNote(noteId)
    queryClient.invalidateQueries({ queryKey: ['coach-notes', clientId] })
  }

  if (clientLoading) {
    return (
      <div className="min-h-screen bg-zinc-950 p-6">
        <Skeleton className="mb-6 h-6 w-32 rounded-lg bg-zinc-800" />
        <Skeleton className="mb-8 h-32 rounded-2xl bg-zinc-800" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {[0,1,2,3].map(i => <Skeleton key={i} className="h-48 rounded-2xl bg-zinc-800" />)}
        </div>
      </div>
    )
  }

  if (clientError || !client) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 text-center p-6">
        <AlertTriangle className="mb-4 h-10 w-10 text-red-600" />
        <p className="text-sm text-zinc-400">Client not found or access denied.</p>
        <Link href="/coach/clients" className="mt-4 text-sm text-indigo-400 hover:underline">
          ← Back to clients
        </Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-6xl px-6 py-8">

        {/* ── Back + refresh ──────────────────────────────────────────── */}
        <div className="mb-6 flex items-center justify-between">
          <Link href="/coach/clients" className="flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-300">
            <ChevronLeft className="h-4 w-4" /> Clients
          </Link>
          <button
            onClick={() => {
              queryClient.invalidateQueries({ queryKey: ['client-detail', clientId] })
              queryClient.invalidateQueries({ queryKey: ['client-programs', clientId] })
            }}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-700 text-zinc-500 hover:text-zinc-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* ── Profile header ──────────────────────────────────────────── */}
        <div className="mb-8 flex flex-col gap-5 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 sm:flex-row sm:items-start">
          {/* Avatar */}
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-indigo-900/50 text-2xl font-bold text-indigo-300">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="h-16 w-16 rounded-2xl object-cover" />
            ) : (
              (profile?.full_name ?? profile?.email ?? '?').charAt(0).toUpperCase()
            )}
          </div>

          {/* Details */}
          <div className="flex-1">
            <h1 className="text-xl font-bold text-zinc-100">{profile?.full_name ?? 'Unknown'}</h1>
            <p className="mt-0.5 text-sm text-zinc-500">{profile?.email}</p>
            {(client as any).goal && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-zinc-500">
                <Target className="h-3.5 w-3.5" />
                <span>{(client as any).goal}</span>
              </div>
            )}
            <div className="mt-3 flex items-center gap-2">
              <Badge className={cn(
                'text-[10px]',
                (client as any).status === 'active'
                  ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800/40'
                  : 'bg-zinc-800 text-zinc-500 border-zinc-700',
              )}>
                {(client as any).status}
              </Badge>
              <span className="text-xs text-zinc-600">
                Client since {format(new Date((client as any).created_at), 'MMM d, yyyy')}
              </span>
            </div>
          </div>

          {/* KPIs */}
          <div className="flex gap-3 sm:flex-col sm:items-end">
            <div className="text-right">
              <p className="text-xl font-bold tabular-nums text-zinc-100">
                {(client as any).current_weight_kg != null ? `${(client as any).current_weight_kg} kg` : '—'}
              </p>
              <p className="text-[10px] text-zinc-600">current weight</p>
            </div>
            <div className="text-right">
              <p className={cn('text-xl font-bold tabular-nums',
                (client as any).compliance_score >= 80 ? 'text-emerald-400' :
                (client as any).compliance_score >= 60 ? 'text-amber-400' : 'text-rose-400'
              )}>
                {(client as any).compliance_score}%
              </p>
              <p className="text-[10px] text-zinc-600">compliance</p>
            </div>
          </div>
        </div>

        {/* ── Main grid ───────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">

          {/* Programs */}
          <Section
            title="Programs"
            icon={<LayoutList className="h-4 w-4" />}
            action={
              <Button size="sm" onClick={() => setAssignOpen(true)}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Assign
              </Button>
            }
          >
            {programsLoading ? (
              <div className="space-y-2 p-4">
                {[0,1].map(i => <Skeleton key={i} className="h-16 rounded-xl bg-zinc-800" />)}
              </div>
            ) : programs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <LayoutList className="mb-3 h-7 w-7 text-zinc-800" />
                <p className="text-sm text-zinc-500">No programs assigned</p>
                <button
                  onClick={() => setAssignOpen(true)}
                  className="mt-2 text-xs text-indigo-400 hover:underline"
                >
                  Assign one now →
                </button>
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/60">
                {programActionError && (
                  <p className="px-5 py-2 text-xs text-red-400">{programActionError}</p>
                )}
                {programs.map(ap => {
                  const prog = (ap as any).programs as { name: string; duration_weeks: number } | null
                  return (
                    <div key={ap.id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="text-sm font-medium text-zinc-100">{prog?.name ?? 'Unknown'}</p>
                        <p className="text-[11px] text-zinc-600">
                          Started {format(new Date(ap.start_date), 'MMM d, yyyy')}
                          {' · '}Week {ap.current_week ?? 1}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge className={cn(
                          'text-[10px]',
                          ap.status === 'active'
                            ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800/40'
                            : 'bg-zinc-800 text-zinc-500 border-zinc-700',
                        )}>
                          {ap.status}
                        </Badge>
                        {ap.status === 'active' && (
                          <>
                            <button
                              title="Refresh snapshot (re-sync templates)"
                              disabled={refreshingProgram === ap.id}
                              onClick={async () => {
                                setProgramActionError(null)
                                setRefreshingProgram(ap.id)
                                const { error } = await refreshProgramSnapshot(ap.id, clientId)
                                setRefreshingProgram(null)
                                if (error) setProgramActionError(error)
                                else queryClient.invalidateQueries({ queryKey: ['client-programs', clientId] })
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-indigo-400 disabled:opacity-40"
                            >
                              {refreshingProgram === ap.id
                                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                : <RefreshCw className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              title="Remove program"
                              disabled={removingProgram === ap.id}
                              onClick={async () => {
                                if (!confirm('Remove this program from the client?')) return
                                setProgramActionError(null)
                                setRemovingProgram(ap.id)
                                const { error } = await removeAssignedProgram(ap.id, clientId)
                                setRemovingProgram(null)
                                if (error) setProgramActionError(error)
                                else queryClient.invalidateQueries({ queryKey: ['client-programs', clientId] })
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-red-400 disabled:opacity-40"
                            >
                              {removingProgram === ap.id
                                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                : <Trash2 className="h-3.5 w-3.5" />}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Section>

          {/* Recent workouts */}
          <Section title="Recent Workouts" icon={<Dumbbell className="h-4 w-4" />}>
            {workoutsLoading ? (
              <div className="space-y-2 p-4">
                {[0,1,2].map(i => <Skeleton key={i} className="h-12 rounded-xl bg-zinc-800" />)}
              </div>
            ) : workouts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Dumbbell className="mb-3 h-7 w-7 text-zinc-800" />
                <p className="text-sm text-zinc-500">No workouts logged yet</p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/60">
                {workouts.map(w => (
                  <div key={w.id} className="flex items-center justify-between px-5 py-3">
                    <div>
                      <p className="text-sm font-medium text-zinc-200">{w.name}</p>
                      <p className="text-[11px] text-zinc-600">
                        {w.completed_at
                          ? formatDistanceToNow(new Date(w.completed_at), { addSuffix: true })
                          : '—'}
                        {w.duration_seconds
                          ? ` · ${Math.round(w.duration_seconds / 60)}min`
                          : ''}
                      </p>
                    </div>
                    {w.total_volume_kg != null && (
                      <span className="text-xs tabular-nums text-zinc-500">{w.total_volume_kg}kg vol</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Check-ins */}
          <Section title="Check-in History" icon={<ClipboardCheck className="h-4 w-4" />}>
            {checkinsLoading ? (
              <div className="space-y-2 p-4">
                {[0,1,2].map(i => <Skeleton key={i} className="h-12 rounded-xl bg-zinc-800" />)}
              </div>
            ) : checkins.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <ClipboardCheck className="mb-3 h-7 w-7 text-zinc-800" />
                <p className="text-sm text-zinc-500">No check-ins submitted yet</p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/60">
                {checkins.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { setSelectedCheckin(c); setResponseText((c as any).coach_response ?? ''); setResponseError(null) }}
                    className="flex w-full items-center justify-between px-5 py-3 text-left hover:bg-zinc-900/60 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium text-zinc-200">
                        Week of {format(new Date(c.week_start_date), 'MMM d, yyyy')}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-600">
                        {c.energy_level != null       && <span>Energy {c.energy_level}/10</span>}
                        {c.adherence_training != null && <span>Adherence {c.adherence_training}/10</span>}
                        {(c as any).avg_weight_kg != null && <span>{(c as any).avg_weight_kg}kg</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge className={cn(
                        'text-[10px]',
                        c.status === 'reviewed'
                          ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800/40'
                          : 'bg-amber-950/40 text-amber-400 border-amber-800/40',
                      )}>
                        {c.status}
                      </Badge>
                      <ChevronRight className="h-3.5 w-3.5 text-zinc-700" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Section>

          {/* Coach notes */}
          <Section title="Coach Notes" icon={<FileText className="h-4 w-4" />}>
            {/* Add note */}
            <form onSubmit={handleSaveNote} className="border-b border-zinc-800 p-4">
              <Textarea
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
                placeholder="Add a note…"
                rows={2}
                className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              <div className="mt-2 flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-500">
                  <input
                    type="checkbox"
                    checked={notePinned}
                    onChange={e => setNotePinned(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-900 text-indigo-600"
                  />
                  Pin
                </label>
                <Button type="submit" size="sm" disabled={!noteText.trim() || savingNote}>
                  {savingNote ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Save
                </Button>
              </div>
            </form>

            {/* Notes list */}
            <div className="max-h-64 overflow-y-auto">
              {notesLoading ? (
                <div className="space-y-2 p-4">
                  {[0,1].map(i => <Skeleton key={i} className="h-16 rounded-xl bg-zinc-800" />)}
                </div>
              ) : notes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <FileText className="mb-2 h-6 w-6 text-zinc-800" />
                  <p className="text-xs text-zinc-600">No notes yet</p>
                </div>
              ) : (
                notes.map(note => (
                  <div
                    key={note.id}
                    className={cn(
                      'group border-b border-zinc-800/60 px-4 py-3 last:border-0',
                      note.is_pinned && 'bg-indigo-950/10',
                    )}
                  >
                    {note.is_pinned && (
                      <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-500">
                        <Pin className="h-2.5 w-2.5" /> Pinned
                      </div>
                    )}
                    <p className="text-sm leading-relaxed text-zinc-200 whitespace-pre-wrap">{note.content}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="text-[10px] text-zinc-700">
                        {formatDistanceToNow(new Date(note.created_at), { addSuffix: true })}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note.id)}
                        className="flex items-center gap-1 text-[11px] text-zinc-700 opacity-0 transition-opacity group-hover:opacity-100 hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Section>

        </div>
      </div>

      <AssignProgramDialog open={assignOpen} onClose={() => setAssignOpen(false)} clientId={clientId} />

      {/* ── Check-in detail dialog ───────────────────────────────────── */}
      {selectedCheckin && (
        <Dialog open onOpenChange={v => { if (!v) { setSelectedCheckin(null); setResponseText(''); setResponseError(null) } }}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                Week of {format(new Date((selectedCheckin as any).week_start_date), 'MMM d, yyyy')}
              </DialogTitle>
              <DialogDescription>
                Submitted {formatDistanceToNow(new Date((selectedCheckin as any).created_at), { addSuffix: true })}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 text-sm">
              {/* Metrics row */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Energy',     value: (selectedCheckin as any).energy_level,        suffix: '/10' },
                  { label: 'Stress',     value: (selectedCheckin as any).stress_level,         suffix: '/10' },
                  { label: 'Sleep quality', value: (selectedCheckin as any).sleep_quality,    suffix: '/10' },
                  { label: 'Train adherence', value: (selectedCheckin as any).adherence_training, suffix: '/10' },
                  { label: 'Nutrition adherence', value: (selectedCheckin as any).adherence_nutrition, suffix: '/10' },
                  { label: 'Sleep hours', value: (selectedCheckin as any).avg_sleep_hours,    suffix: 'h' },
                  { label: 'Avg weight', value: (selectedCheckin as any).avg_weight_kg,       suffix: ' kg' },
                  { label: 'Avg calories', value: (selectedCheckin as any).avg_calories,      suffix: ' kcal' },
                  { label: 'Avg steps',  value: (selectedCheckin as any).avg_steps,           suffix: '' },
                  { label: 'Workouts',   value: (selectedCheckin as any).total_workouts_completed, suffix: '' },
                ].filter(m => m.value != null).map(m => (
                  <div key={m.label} className="rounded-xl border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-center">
                    <p className="text-lg font-bold tabular-nums text-zinc-100">{m.value}{m.suffix}</p>
                    <p className="text-[10px] text-zinc-600">{m.label}</p>
                  </div>
                ))}
              </div>

              {/* Text fields */}
              {(selectedCheckin as any).wins && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-500">Wins</p>
                  <p className="whitespace-pre-wrap text-zinc-300 leading-relaxed">{(selectedCheckin as any).wins}</p>
                </div>
              )}
              {(selectedCheckin as any).struggles && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-amber-500">Struggles</p>
                  <p className="whitespace-pre-wrap text-zinc-300 leading-relaxed">{(selectedCheckin as any).struggles}</p>
                </div>
              )}
              {(selectedCheckin as any).questions && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-indigo-400">Questions</p>
                  <p className="whitespace-pre-wrap text-zinc-300 leading-relaxed">{(selectedCheckin as any).questions}</p>
                </div>
              )}
              {(selectedCheckin as any).coach_response && (
                <div className="rounded-xl border border-indigo-800/40 bg-indigo-950/20 p-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-indigo-400">Coach response</p>
                  <p className="whitespace-pre-wrap text-zinc-300 leading-relaxed">{(selectedCheckin as any).coach_response}</p>
                  {(selectedCheckin as any).coach_responded_at && (
                    <p className="mt-1 text-[10px] text-zinc-700">
                      {formatDistanceToNow(new Date((selectedCheckin as any).coach_responded_at), { addSuffix: true })}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Coach response area */}
            <div className="space-y-2 pt-2 border-t border-zinc-800">
              <Label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Your response to client</Label>
              <Textarea
                rows={4}
                placeholder="Write your feedback, adjustments, or encouragement…"
                value={responseText}
                onChange={e => setResponseText(e.target.value)}
                className="resize-none text-sm"
              />
              {responseError && (
                <p className="text-xs text-red-400">{responseError}</p>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => { setSelectedCheckin(null); setResponseText(''); setResponseError(null) }}>Close</Button>
              <Button
                disabled={savingResponse || !responseText.trim()}
                onClick={async () => {
                  setSavingResponse(true)
                  setResponseError(null)
                  try {
                    const { respondToCheckin } = await import('@/actions/metrics.actions')
                    const result = await respondToCheckin({
                      checkin_id:     (selectedCheckin as any).id,
                      coach_response: responseText.trim(),
                    })
                    if (result.error) {
                      setResponseError(result.error)
                    } else {
                      queryClient.invalidateQueries({ queryKey: ['client-checkins', clientId] })
                      setSelectedCheckin(null)
                      setResponseText('')
                    }
                  } catch {
                    setResponseError('Network error — please try again.')
                  } finally {
                    setSavingResponse(false)
                  }
                }}
              >
                {savingResponse ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Saving…</> : 'Confirm & Respond'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
