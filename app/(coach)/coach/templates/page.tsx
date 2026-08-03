'use client'

// =============================================================================
// Coach Templates Page  —  /coach/templates
//
// Build and manage reusable workout templates.
//   • List all templates (expandable cards)
//   • Create / edit / archive / duplicate templates
//   • Add / edit / remove exercises from each template
//   • Drag-to-reorder exercises within a template (dnd-kit sortable)
// =============================================================================

import React, { useState, useTransition, useCallback } from 'react'
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext, useSortable, verticalListSortingStrategy, arrayMove,
} from '@dnd-kit/sortable'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { CSS } from '@dnd-kit/utilities'
import {
  Plus, ChevronDown, ChevronUp, GripVertical, Pencil, Trash2,
  Copy, Archive, Loader2, AlertTriangle, XCircle, CheckCircle,
  Dumbbell, Clock, Search, RefreshCw,
} from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createClient }            from '@/lib/supabase/client'
import {
  createTemplate, updateTemplate, archiveTemplate, duplicateTemplate,
  addExerciseToTemplate, updateExerciseSlot, removeExerciseFromTemplate,
  reorderTemplateExercises, deleteTemplate,
} from '@/actions/template.actions'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Button }   from '@/components/ui/button'
import { Input }    from '@/components/ui/input'
import { Label }    from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { cn }       from '@/lib/utils'
import type { Exercise, WorkoutTemplate, TemplateExercise } from '@/types'

// =============================================================================
// Types
// =============================================================================

type TemplateSlot = TemplateExercise & {
  exercise: Pick<Exercise, 'id' | 'name' | 'muscle_groups' | 'equipment' | 'movement_pattern'> & {
    is_archived: boolean
  }
}

type FullTemplate = WorkoutTemplate & { template_exercises: TemplateSlot[] }

// =============================================================================
// Data hooks
// =============================================================================

function useTemplates() {
  const supabase = createClient()
  return useQuery<FullTemplate[]>({
    queryKey: ['templates-full'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workout_templates')
        .select(`
          *,
          template_exercises (
            *,
            exercise:exercises ( id, name, muscle_groups, equipment, movement_pattern, is_archived )
          )
        `)
        .eq('is_archived', false)
        .order('name')
      if (error) throw new Error(error.message)
      return (data ?? []).map(t => ({
        ...t,
        template_exercises: [...(t.template_exercises as TemplateSlot[])].sort(
          (a, b) => a.position - b.position,
        ),
      })) as FullTemplate[]
    },
    staleTime: 1000 * 60 * 2,
  })
}

function useExerciseLibrary() {
  const supabase = createClient()
  return useQuery<Exercise[]>({
    queryKey: ['exercises', false],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exercises')
        .select('id, name, muscle_groups, equipment, movement_pattern, description')
        .eq('is_archived', false)
        .order('name')
      if (error) throw new Error(error.message)
      return (data ?? []) as Exercise[]
    },
    staleTime: 1000 * 60 * 5,
  })
}

// =============================================================================
// Sortable exercise row
// =============================================================================

function SortableExerciseRow({
  slot, onRemove, onEdit, isRemoving,
}: {
  slot: TemplateSlot
  onRemove: (id: string) => void
  onEdit: (slot: TemplateSlot) => void
  isRemoving: boolean
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: slot.id })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'group flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 transition-shadow',
        isDragging && 'z-10 opacity-50 shadow-xl shadow-black/40',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="shrink-0 cursor-grab touch-none text-zinc-700 hover:text-zinc-500 active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className={cn(
            'truncate text-sm font-medium',
            slot.exercise?.is_archived ? 'text-zinc-500 line-through' : 'text-zinc-100',
          )}>
            {slot.exercise?.name}
          </p>
          {slot.exercise?.is_archived && (
            <span className="shrink-0 rounded border border-amber-800/40 bg-amber-950/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-500">
              Archived
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-zinc-600">
          <span>{slot.sets}×{slot.reps ?? '?'}</span>
          {slot.weight_note && <span>{slot.weight_note}</span>}
          {slot.rpe         && <span>RPE {slot.rpe}</span>}
          {slot.rest_seconds != null && <span>Rest {slot.rest_seconds}s</span>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={() => onEdit(slot)}
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 text-zinc-500 hover:text-indigo-400"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onRemove(slot.id)}
          disabled={isRemoving}
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 text-zinc-500 hover:text-rose-400 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

// =============================================================================
// Add Exercise Dialog
// =============================================================================

function AddExerciseDialog({
  open, templateId, nextPosition, onClose,
}: {
  open: boolean
  templateId: string
  nextPosition: number
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { data: exercises = [] } = useExerciseLibrary()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({
    exercise_id: '', sets: '3', reps: '', weight_note: '', rpe: '', rest_seconds: '', notes: '',
  })

  const filtered = exercises.filter(e =>
    e.name.toLowerCase().includes(search.toLowerCase()),
  )

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.exercise_id) { setError('Select an exercise.'); return }
    setError(null)
    startTransition(async () => {
      const res = await addExerciseToTemplate({
        template_id:  templateId,
        exercise_id:  form.exercise_id,
        position:     nextPosition,
        sets:         parseInt(form.sets) || 3,
        reps:         form.reps         || null,
        weight_note:  form.weight_note  || null,
        rpe:          form.rpe          ? parseFloat(form.rpe) : null,
        rest_seconds: form.rest_seconds ? parseInt(form.rest_seconds) : null,
        notes:        form.notes        || null,
      })
      if (res.error) { setError(res.error); return }
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
      onClose()
      setForm({ exercise_id: '', sets: '3', reps: '', weight_note: '', rpe: '', rest_seconds: '', notes: '' })
      setSearch('')
    })
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Exercise</DialogTitle>
          <DialogDescription>Select an exercise and configure sets, reps, and intensity.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Exercise picker */}
          <div>
            <Label>Exercise *</Label>
            <div className="relative mt-1.5">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search exercises…"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div className="mt-1.5 max-h-36 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900">
              {filtered.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-zinc-600">No exercises found</p>
              ) : filtered.map(ex => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setForm(f => ({ ...f, exercise_id: ex.id }))}
                  className={cn(
                    'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-zinc-800/60',
                    form.exercise_id === ex.id && 'bg-indigo-900/30 text-indigo-300',
                  )}
                >
                  <span className="truncate">{ex.name}</span>
                  {ex.muscle_groups?.[0] && (
                    <span className="ml-auto shrink-0 text-[10px] text-zinc-600 capitalize">{ex.muscle_groups[0]}</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Sets / Reps / Weight */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="add-sets">Sets</Label>
              <Input id="add-sets" type="number" min="1" max="20" value={form.sets}
                onChange={e => setForm(f => ({ ...f, sets: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="add-reps">Reps</Label>
              <Input id="add-reps" value={form.reps} placeholder="8-12"
                onChange={e => setForm(f => ({ ...f, reps: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="add-weight">Weight note</Label>
              <Input id="add-weight" value={form.weight_note} placeholder="70% 1RM"
                onChange={e => setForm(f => ({ ...f, weight_note: e.target.value }))} className="mt-1" />
            </div>
          </div>

          {/* RPE / Rest */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="add-rpe">RPE (1–10)</Label>
              <Input id="add-rpe" type="number" min="1" max="10" step="0.5" value={form.rpe}
                onChange={e => setForm(f => ({ ...f, rpe: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="add-rest">Rest (seconds)</Label>
              <Input id="add-rest" type="number" min="0" max="600" value={form.rest_seconds}
                onChange={e => setForm(f => ({ ...f, rest_seconds: e.target.value }))} className="mt-1" />
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-400">
              <XCircle className="h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending || !form.exercise_id}>
              {pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Add Exercise
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// Edit Slot Dialog
// =============================================================================

function EditSlotDialog({
  slot, onClose,
}: {
  slot: TemplateSlot
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    sets:         String(slot.sets),
    reps:         slot.reps         ?? '',
    weight_note:  slot.weight_note  ?? '',
    rpe:          slot.rpe          != null ? String(slot.rpe) : '',
    rest_seconds: slot.rest_seconds != null ? String(slot.rest_seconds) : '',
    notes:        slot.notes        ?? '',
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = await updateExerciseSlot({
        id:           slot.id,
        template_id:  slot.template_id,
        sets:         parseInt(form.sets) || 3,
        reps:         form.reps         || null,
        weight_note:  form.weight_note  || null,
        rpe:          form.rpe          ? parseFloat(form.rpe) : null,
        rest_seconds: form.rest_seconds ? parseInt(form.rest_seconds) : null,
        notes:        form.notes        || null,
      })
      if (res.error) { setError(res.error); return }
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
      onClose()
    })
  }

  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit: {slot.exercise?.name}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="e-sets">Sets</Label>
              <Input id="e-sets" type="number" min="1" max="20" value={form.sets}
                onChange={e => setForm(f => ({ ...f, sets: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="e-reps">Reps</Label>
              <Input id="e-reps" value={form.reps} placeholder="8-12"
                onChange={e => setForm(f => ({ ...f, reps: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="e-weight">Weight</Label>
              <Input id="e-weight" value={form.weight_note} placeholder="70% 1RM"
                onChange={e => setForm(f => ({ ...f, weight_note: e.target.value }))} className="mt-1" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="e-rpe">RPE</Label>
              <Input id="e-rpe" type="number" min="1" max="10" step="0.5" value={form.rpe}
                onChange={e => setForm(f => ({ ...f, rpe: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="e-rest">Rest (s)</Label>
              <Input id="e-rest" type="number" min="0" max="600" value={form.rest_seconds}
                onChange={e => setForm(f => ({ ...f, rest_seconds: e.target.value }))} className="mt-1" />
            </div>
          </div>
          <div>
            <Label htmlFor="e-notes">Notes</Label>
            <Input id="e-notes" value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className="mt-1" />
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-400">
              <XCircle className="h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// Template Card
// =============================================================================

function TemplateCard({ template }: { template: FullTemplate }) {
  const queryClient = useQueryClient()
  const [expanded,     setExpanded]     = useState(false)
  const [addOpen,      setAddOpen]      = useState(false)
  const [editSlot,     setEditSlot]     = useState<TemplateSlot | null>(null)
  const [slots,        setSlots]        = useState(template.template_exercises)
  const [pending,      startTransition] = useTransition()
  const [removeId,     setRemoveId]     = useState<string | null>(null)

  // Keep local slots in sync when query re-fetches
  React.useEffect(() => {
    setSlots(template.template_exercises)
  }, [template.template_exercises])

  const sensors = useSensors(useSensor(PointerSensor, {
    activationConstraint: { distance: 5 },
  }))

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = slots.findIndex(s => s.id === active.id)
    const newIndex = slots.findIndex(s => s.id === over.id)
    const reordered = arrayMove(slots, oldIndex, newIndex)
    setSlots(reordered)

    startTransition(async () => {
      await reorderTemplateExercises({
        template_id: template.id,
        ordered_ids: reordered.map(s => s.id),
      })
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
    })
  }

  function handleRemove(slotId: string) {
    setRemoveId(slotId)
    startTransition(async () => {
      await removeExerciseFromTemplate(slotId)
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
      setRemoveId(null)
    })
  }

  function handleArchive() {
    startTransition(async () => {
      await archiveTemplate(template.id)
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
    })
  }

  function handleDelete() {
    if (!window.confirm(`Delete "${template.name}" permanently? This cannot be undone.`)) return
    startTransition(async () => {
      await deleteTemplate(template.id)
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
    })
  }

  function handleDuplicate() {
    startTransition(async () => {
      await duplicateTemplate(template.id)
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
    })
  }

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40">
      {/* Header */}
      <div
        className="flex cursor-pointer items-center gap-3 px-5 py-4"
        onClick={() => setExpanded(e => !e)}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-900/40 border border-indigo-800/40">
          <Dumbbell className="h-4 w-4 text-indigo-400" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-zinc-100">{template.name}</p>
          <div className="flex items-center gap-3 text-[11px] text-zinc-600">
            <span>{slots.length} exercise{slots.length !== 1 ? 's' : ''}</span>
            {template.estimated_duration_minutes && (
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {template.estimated_duration_minutes}min
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
          <button
            onClick={handleDuplicate}
            disabled={pending}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 text-zinc-600 hover:text-zinc-300 disabled:opacity-40"
            title="Duplicate"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleArchive}
            disabled={pending}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 text-zinc-600 hover:text-amber-400 disabled:opacity-40"
            title="Archive"
          >
            <Archive className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleDelete}
            disabled={pending}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 text-zinc-600 hover:text-red-400 disabled:opacity-40"
            title="Delete permanently"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
        {expanded
          ? <ChevronUp className="h-4 w-4 shrink-0 text-zinc-600" />
          : <ChevronDown className="h-4 w-4 shrink-0 text-zinc-600" />}
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="border-t border-zinc-800 px-5 py-4">
          {template.description && (
            <p className="mb-4 text-sm text-zinc-500">{template.description}</p>
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis]}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={slots.map(s => s.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-2">
                {slots.map(slot => (
                  <SortableExerciseRow
                    key={slot.id}
                    slot={slot}
                    onRemove={handleRemove}
                    onEdit={setEditSlot}
                    isRemoving={removeId === slot.id}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          {slots.length === 0 && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Dumbbell className="mb-2 h-6 w-6 text-zinc-800" />
              <p className="text-xs text-zinc-600">No exercises yet — add one below</p>
            </div>
          )}

          <Button
            size="sm"
            variant="outline"
            className="mt-3 w-full"
            onClick={() => setAddOpen(true)}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Exercise
          </Button>
        </div>
      )}

      <AddExerciseDialog
        open={addOpen}
        templateId={template.id}
        nextPosition={slots.length + 1}
        onClose={() => setAddOpen(false)}
      />
      {editSlot && (
        <EditSlotDialog slot={editSlot} onClose={() => setEditSlot(null)} />
      )}
    </div>
  )
}

// =============================================================================
// Create Template Dialog
// =============================================================================

function CreateTemplateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', description: '', duration: '' })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { setError('Name is required.'); return }
    setError(null)
    startTransition(async () => {
      const res = await createTemplate({
        name:                       form.name.trim(),
        description:                form.description || null,
        estimated_duration_minutes: form.duration ? parseInt(form.duration) : null,
      })
      if (res.error) { setError(res.error); return }
      queryClient.invalidateQueries({ queryKey: ['templates-full'] })
      onClose()
      setForm({ name: '', description: '', duration: '' })
    })
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New Template</DialogTitle>
          <DialogDescription>Create a reusable workout blueprint. Add exercises after creating.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="t-name">Name *</Label>
            <Input id="t-name" value={form.name} required autoFocus
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Upper Body Push A" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="t-desc">Description</Label>
            <Textarea id="t-desc" value={form.description} rows={2}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              placeholder="Optional notes about this template…"
              className="mt-1 w-full resize-none rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-sm text-red-400">
              <XCircle className="h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending || !form.name.trim()}>
              {pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Create Template
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// Page
// =============================================================================

export default function CoachTemplatesPage() {
  const queryClient = useQueryClient()
  const { data: templates = [], isLoading, isError, isFetching } = useTemplates()
  const [createOpen, setCreateOpen] = useState(false)
  const [search, setSearch]         = useState('')

  const filtered = templates.filter(t =>
    t.name.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-4xl px-6 py-8">

        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Template Builder</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Build reusable workout blueprints, then assign them inside Programs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => queryClient.invalidateQueries({ queryKey: ['templates-full'] })}
              disabled={isFetching}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-700 text-zinc-500 hover:text-zinc-300 disabled:opacity-40"
            >
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
            </button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Template
            </Button>
          </div>
        </div>

        {/* Search */}
        {templates.length > 4 && (
          <div className="relative mb-4 max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search templates…"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        )}

        {/* Content */}
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map(i => (
              <Skeleton key={i} className="h-20 rounded-2xl bg-zinc-800" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-800 py-20 text-center">
            <AlertTriangle className="mb-4 h-10 w-10 text-red-700" />
            <p className="text-sm text-zinc-400">Failed to load templates.</p>
            <Button variant="outline" size="sm" className="mt-4"
              onClick={() => queryClient.invalidateQueries({ queryKey: ['templates-full'] })}>
              Try again
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-800 py-20 text-center">
            <Dumbbell className="mb-4 h-10 w-10 text-zinc-800" />
            <p className="text-sm text-zinc-400">
              {search ? 'No templates match your search.' : 'No templates yet.'}
            </p>
            {!search && (
              <Button size="sm" className="mt-4" onClick={() => setCreateOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Create your first template
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(t => (
              <TemplateCard key={t.id} template={t} />
            ))}
          </div>
        )}
      </div>

      <CreateTemplateDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  )
}
