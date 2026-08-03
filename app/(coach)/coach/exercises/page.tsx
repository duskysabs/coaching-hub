'use client'

// =============================================================================
// Coach Exercises Page  —  /coach/exercises
//
// Exercise library manager with:
//   • Category tabs (All + muscle groups)
//   • Search filter
//   • Grid of exercise cards with Edit / Archive actions
//   • Create / Edit dialog (CRUD via server actions)
//
// Data: exercises table filtered by authenticated coach_id
// =============================================================================

import React, { useState, useMemo, useTransition } from 'react'
import {
  Plus, Search, Archive, Pencil, Dumbbell,
  Video, AlertTriangle, Loader2, XCircle,
  RefreshCw, ArchiveRestore, CheckCircle, Trash2,
} from 'lucide-react'
import { useQuery, useQueryClient }   from '@tanstack/react-query'
import { createClient }               from '@/lib/supabase/client'
import { createExercise, updateExercise, archiveExercise, restoreExercise, deleteExercise } from '@/actions/exercise.actions'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Button }    from '@/components/ui/button'
import { Input }     from '@/components/ui/input'
import { Label }     from '@/components/ui/label'
import { Skeleton }  from '@/components/ui/skeleton'
import { Badge }     from '@/components/ui/badge'
import { Textarea }  from '@/components/ui/textarea'
import { cn }        from '@/lib/utils'
import type { Exercise, MovementPattern } from '@/types'

// =============================================================================
// Types
// =============================================================================

type ExerciseForm = {
  name:             string
  description:      string
  muscle_groups:    string[]   // array of selected muscle group strings
  equipment:        string
  movement_pattern: MovementPattern | ''
  video_url:        string
  is_public:        boolean
}

const BLANK_FORM: ExerciseForm = {
  name:             '',
  description:      '',
  muscle_groups:    [],
  equipment:        '',
  movement_pattern: '',
  video_url:        '',
  is_public:        false,
}

// Tabs use 'All' as a sentinel; form options exclude it
const MUSCLE_GROUP_TABS = [
  'All', 'Chest', 'Back', 'Quads', 'Hamstrings', 'Glutes',
  'Shoulders', 'Biceps', 'Triceps', 'Core', 'Calves', 'Cardio',
] as const

const MUSCLE_GROUP_OPTIONS = [
  'Chest', 'Back', 'Quads', 'Hamstrings', 'Glutes',
  'Shoulders', 'Biceps', 'Triceps', 'Core', 'Calves', 'Cardio',
] as const

const EQUIPMENT_OPTIONS = [
  'Barbells', 'Dumbbells', 'Bodyweight', 'Other',
] as const

const MOVEMENT_PATTERNS: MovementPattern[] = [
  'push', 'pull', 'hinge', 'squat', 'carry', 'rotation', 'isometric', 'other',
]

// =============================================================================
// Hooks
// =============================================================================

function useExercises(includeArchived = false) {
  const supabase = createClient()
  return useQuery<Exercise[]>({
    queryKey: ['exercises', includeArchived],
    queryFn:  async () => {
      let q = supabase.from('exercises').select('*').order('name')
      if (!includeArchived) q = q.eq('is_archived', false)
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return (data ?? []) as Exercise[]
    },
    staleTime: 1000 * 60 * 5,
  })
}

// =============================================================================
// Exercise card
// =============================================================================

interface ExerciseCardProps {
  exercise:  Exercise
  onEdit:    (e: Exercise) => void
  onArchive: (id: string) => void
  onRestore: (id: string) => void
  onDelete:  (id: string) => void
}

function ExerciseCard({ exercise, onEdit, onArchive, onRestore, onDelete }: ExerciseCardProps) {
  return (
    <div className={cn(
      'group flex flex-col rounded-2xl border p-4 transition-colors',
      exercise.is_archived
        ? 'border-zinc-800/50 bg-zinc-900/20 opacity-60'
        : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700',
    )}>
      {/* Thumbnail / icon */}
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-zinc-500">
        {exercise.thumbnail_url ? (
          <img
            src={exercise.thumbnail_url}
            alt=""
            className="h-10 w-10 rounded-xl object-cover"
          />
        ) : (
          <Dumbbell className="h-5 w-5" />
        )}
      </div>

      {/* Name */}
      <p className="font-semibold leading-snug text-zinc-100 line-clamp-2">{exercise.name}</p>

      {/* Description */}
      {exercise.description && (
        <p className="mt-1 text-xs leading-relaxed text-zinc-600 line-clamp-2">{exercise.description}</p>
      )}

      {/* Muscle groups */}
      {exercise.muscle_groups.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {exercise.muscle_groups.slice(0, 3).map(g => (
            <Badge
              key={g}
              variant="secondary"
              className="h-4.5 bg-zinc-800 px-1.5 text-[10px] text-zinc-500"
            >
              {g}
            </Badge>
          ))}
          {exercise.muscle_groups.length > 3 && (
            <Badge variant="secondary" className="h-4.5 bg-zinc-800 px-1.5 text-[10px] text-zinc-600">
              +{exercise.muscle_groups.length - 3}
            </Badge>
          )}
        </div>
      )}

      {/* Meta row */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-zinc-700">
        {exercise.movement_pattern && (
          <span className="capitalize">{exercise.movement_pattern}</span>
        )}
        {exercise.equipment && (
          <span className="capitalize">{exercise.equipment}</span>
        )}
        {exercise.video_url && (
          <a
            href={exercise.video_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={e => e.stopPropagation()}
            className="flex items-center gap-0.5 text-indigo-600 hover:text-indigo-400"
          >
            <Video className="h-3 w-3" /> Video
          </a>
        )}
      </div>

      {/* Actions */}
      <div className="mt-auto flex items-center gap-1.5 pt-4">
        {!exercise.is_archived ? (
          <>
            <button
              type="button"
              onClick={() => onEdit(exercise)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 py-1.5 text-xs text-zinc-400 transition-colors hover:border-indigo-500/50 hover:text-indigo-400"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
            <button
              type="button"
              onClick={() => onArchive(exercise.id)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 text-zinc-600 transition-colors hover:border-rose-500/50 hover:text-rose-400"
              title="Archive exercise"
            >
              <Archive className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onRestore(exercise.id)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 py-1.5 text-xs text-zinc-500 transition-colors hover:border-emerald-500/50 hover:text-emerald-400"
            >
              <ArchiveRestore className="h-3.5 w-3.5" /> Restore
            </button>
            <button
              type="button"
              onClick={() => onDelete(exercise.id)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 text-zinc-600 transition-colors hover:border-red-500/50 hover:text-red-400"
              title="Permanently delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// Exercise Form Dialog
// =============================================================================

interface ExerciseDialogProps {
  open:     boolean
  onClose:  () => void
  editing:  Exercise | null
}

function ExerciseDialog({ open, onClose, editing }: ExerciseDialogProps) {
  const queryClient     = useQueryClient()
  const [pending, startTransition] = useTransition()
  const [error, setError]   = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const [form, setForm] = useState<ExerciseForm>(() =>
    editing
      ? {
          name:             editing.name,
          description:      editing.description ?? '',
          muscle_groups:    editing.muscle_groups,
          equipment:        editing.equipment ?? '',
          movement_pattern: (editing.movement_pattern ?? '') as MovementPattern | '',
          video_url:        editing.video_url ?? '',
          is_public:        editing.is_public,
        }
      : BLANK_FORM,
  )

  // Sync form when editing target changes
  React.useEffect(() => {
    setError(null)
    setSuccess(false)
    setForm(
      editing
        ? {
            name:             editing.name,
            description:      editing.description ?? '',
            muscle_groups:    editing.muscle_groups,
            equipment:        editing.equipment ?? '',
            movement_pattern: (editing.movement_pattern ?? '') as MovementPattern | '',
            video_url:        editing.video_url ?? '',
            is_public:        editing.is_public,
          }
        : BLANK_FORM,
    )
  }, [editing, open])

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const { name, value, type } = e.target
    setForm(f => ({
      ...f,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
    }))
  }

  function toggleMuscleGroup(group: string) {
    setForm(f => ({
      ...f,
      muscle_groups: f.muscle_groups.includes(group)
        ? f.muscle_groups.filter(g => g !== group)
        : [...f.muscle_groups, group],
    }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const payload = {
        name:             form.name,
        description:      form.description || null,
        muscle_groups:    form.muscle_groups,
        equipment:        form.equipment || null,
        movement_pattern: (form.movement_pattern || null) as MovementPattern | null,
        video_url:        form.video_url || null,
        is_public:        form.is_public,
      }

      const result = editing
        ? await updateExercise({ id: editing.id, ...payload })
        : await createExercise(payload)

      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(true)
        queryClient.invalidateQueries({ queryKey: ['exercises'] })
        setTimeout(() => { setSuccess(false); onClose() }, 800)
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Exercise' : 'New Exercise'}</DialogTitle>
          <DialogDescription>
            {editing ? 'Update the exercise details below.' : 'Add a new exercise to your library.'}
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div className="flex flex-col items-center gap-3 py-10">
            <CheckCircle className="h-10 w-10 text-emerald-400" />
            <p className="text-sm text-zinc-300">{editing ? 'Exercise updated!' : 'Exercise created!'}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Name */}
            <div>
              <Label htmlFor="ex-name">Name *</Label>
              <Input
                id="ex-name"
                name="name"
                required
                value={form.name}
                onChange={handleChange}
                placeholder="e.g. Barbell Back Squat"
                className="mt-1"
              />
            </div>

            {/* Description */}
            <div>
              <Label htmlFor="ex-desc">Instructions / Notes</Label>
              <Textarea
                id="ex-desc"
                name="description"
                value={form.description}
                onChange={handleChange}
                placeholder="Cue notes, form tips…"
                rows={3}
                className="mt-1 w-full resize-none rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {/* Muscle groups — checkbox grid */}
            <div>
              <Label>Muscle groups</Label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                {MUSCLE_GROUP_OPTIONS.map(g => {
                  const checked = form.muscle_groups.includes(g)
                  return (
                    <label
                      key={g}
                      className={cn(
                        'flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                        checked
                          ? 'border-indigo-500/50 bg-indigo-900/20 text-indigo-300'
                          : 'border-zinc-700 text-zinc-500 hover:border-zinc-600 hover:text-zinc-400',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMuscleGroup(g)}
                        className="sr-only"
                      />
                      {g}
                    </label>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Equipment — dropdown */}
              <div>
                <Label htmlFor="ex-equip">Equipment</Label>
                <select
                  id="ex-equip"
                  name="equipment"
                  value={form.equipment}
                  onChange={handleChange}
                  className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value="">None / unspecified</option>
                  {EQUIPMENT_OPTIONS.map(e => (
                    <option key={e} value={e}>{e}</option>
                  ))}
                </select>
              </div>

              {/* Movement pattern */}
              <div>
                <Label htmlFor="ex-pattern">Movement pattern</Label>
                <select
                  id="ex-pattern"
                  name="movement_pattern"
                  value={form.movement_pattern}
                  onChange={handleChange}
                  className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value="">None</option>
                  {MOVEMENT_PATTERNS.map(p => (
                    <option key={p} value={p} className="capitalize">{p}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Video URL */}
            <div>
              <Label htmlFor="ex-video">Demo video URL</Label>
              <Input
                id="ex-video"
                name="video_url"
                type="url"
                value={form.video_url}
                onChange={handleChange}
                placeholder="https://youtube.com/watch?v=…"
                className="mt-1"
              />
            </div>

            {/* Public toggle */}
            <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-400">
              <input
                type="checkbox"
                name="is_public"
                checked={form.is_public}
                onChange={handleChange}
                className="rounded border-zinc-700 bg-zinc-900 text-indigo-600 focus:ring-indigo-500"
              />
              Make this exercise visible to all coaches
            </label>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-400">
                <XCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={pending || !form.name.trim()}>
                {pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                {editing ? 'Save Changes' : 'Create Exercise'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// Main Page
// =============================================================================

export default function CoachExercisesPage() {
  const queryClient = useQueryClient()
  const [showArchived, setShowArchived] = useState(false)
  const { data: exercises = [], isLoading, isError, refetch, isFetching } = useExercises(showArchived)

  const [search, setSearch]   = useState('')
  const [category, setCategory] = useState<string>('All')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<Exercise | null>(null)
  const [archivePending, startArchive] = useTransition()
  const [archiveError, setArchiveError] = useState<string | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [deletePending, startDelete]   = useTransition()

  function openCreate() {
    setEditTarget(null)
    setDialogOpen(true)
  }

  function openEdit(e: Exercise) {
    setEditTarget(e)
    setDialogOpen(true)
  }

  function handleArchive(id: string) {
    setArchiveError(null)
    startArchive(async () => {
      const res = await archiveExercise(id)
      if (res.error) setArchiveError(res.error)
      else queryClient.invalidateQueries({ queryKey: ['exercises'] })
    })
  }

  function handleRestore(id: string) {
    startArchive(async () => {
      await restoreExercise(id)
      queryClient.invalidateQueries({ queryKey: ['exercises'] })
    })
  }

  function handleDelete(id: string) {
    setDeleteConfirmId(id)
  }

  function confirmDelete() {
    if (!deleteConfirmId) return
    const id = deleteConfirmId
    setDeleteConfirmId(null)
    startDelete(async () => {
      await deleteExercise(id)
      queryClient.invalidateQueries({ queryKey: ['exercises'] })
    })
  }

  // Filter by search + category tab
  const filtered = useMemo(() => {
    return exercises.filter(e => {
      const matchCat = category === 'All' || e.muscle_groups.some(
        g => g.toLowerCase() === category.toLowerCase(),
      )
      if (!matchCat) return false
      if (!search) return true
      const q = search.toLowerCase()
      return (
        e.name.toLowerCase().includes(q) ||
        e.description?.toLowerCase().includes(q) ||
        e.muscle_groups.some(g => g.toLowerCase().includes(q)) ||
        e.equipment?.toLowerCase().includes(q)
      )
    })
  }, [exercises, search, category])

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-6 py-8">

        {/* ── Header ─────────────────────────────────────────────────── */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Exercise Library</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {exercises.filter(e => !e.is_archived).length} active exercise{exercises.filter(e => !e.is_archived).length !== 1 ? 's' : ''}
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
            <Button onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" /> New Exercise
            </Button>
          </div>
        </div>

        {archiveError && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-4 py-3 text-sm text-red-400">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {archiveError}
          </div>
        )}

        {/* ── Toolbar ────────────────────────────────────────────────── */}
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Search */}
          <div className="relative max-w-xs flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              placeholder="Search exercises…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          {/* Archive toggle */}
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

        {/* ── Category tabs ───────────────────────────────────────────── */}
        <Tabs value={category} onValueChange={setCategory}>
          <TabsList className="mb-5 flex-wrap gap-1 h-auto">
            {MUSCLE_GROUP_TABS.map(g => (
              <TabsTrigger key={g} value={g}>{g}</TabsTrigger>
            ))}
          </TabsList>

          {MUSCLE_GROUP_TABS.map(g => (
            <TabsContent key={g} value={g}>
              {/* Loading */}
              {isLoading && (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {[...Array(8)].map((_, i) => (
                    <Skeleton key={i} className="h-48 rounded-2xl bg-zinc-800" />
                  ))}
                </div>
              )}

              {/* Error */}
              {isError && !isLoading && (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <AlertTriangle className="mb-4 h-10 w-10 text-red-700" />
                  <p className="text-sm text-zinc-400">Failed to load exercises</p>
                  <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-4">Try again</Button>
                </div>
              )}

              {/* Empty state */}
              {!isLoading && !isError && filtered.length === 0 && (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <Dumbbell className="mb-4 h-10 w-10 text-zinc-800" />
                  <p className="text-sm font-medium text-zinc-400">
                    {search ? 'No exercises match your search' : `No exercises in ${g}`}
                  </p>
                  {g === 'All' && !search && (
                    <Button size="sm" onClick={openCreate} className="mt-4">
                      <Plus className="mr-1.5 h-4 w-4" /> Add your first exercise
                    </Button>
                  )}
                </div>
              )}

              {/* Grid */}
              {!isLoading && !isError && filtered.length > 0 && (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {filtered.map(ex => (
                    <ExerciseCard
                      key={ex.id}
                      exercise={ex}
                      onEdit={openEdit}
                      onArchive={handleArchive}
                      onRestore={handleRestore}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>

      </div>

      {/* ── Create / Edit dialog ─────────────────────────────────────── */}
      <ExerciseDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        editing={editTarget}
      />

      {/* ── Delete confirmation dialog ───────────────────────────────── */}
      <Dialog open={!!deleteConfirmId} onOpenChange={v => !v && setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete exercise?</DialogTitle>
            <DialogDescription>
              This permanently removes the exercise and cannot be undone. It will also be removed from any templates that use it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deletePending}
            >
              {deletePending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
