'use client'

// =============================================================================
// TemplatePalette
// Left-sidebar panel listing all workout templates that can be dragged onto
// day cells in the program builder grid.
//
// Each card uses dnd-kit's useDraggable hook.  While a drag is in progress
// the card shows a dimmed placeholder so the coach knows the source.
// =============================================================================

import React, { useState } from 'react'
import { useDraggable }     from '@dnd-kit/core'
import { CSS }              from '@dnd-kit/utilities'
import { useWorkoutTemplates } from '@/hooks/use-clients'
import { cn }               from '@/lib/utils'
import { Badge }            from '@/components/ui/badge'
import { Skeleton }         from '@/components/ui/skeleton'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TemplateDragData {
  source:        'palette'
  templateId:    string
  templateName:  string
  exerciseCount: number
  estimatedMins: number | null
}

interface TemplatePaletteCardProps {
  id:            string
  name:          string
  exerciseCount: number
  estimatedMins: number | null
}

// ---------------------------------------------------------------------------
// Single draggable template card
// ---------------------------------------------------------------------------

function TemplatePaletteCard({
  id,
  name,
  exerciseCount,
  estimatedMins,
}: TemplatePaletteCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id:   `palette-${id}`,
    data: {
      source:        'palette',
      templateId:    id,
      templateName:  name,
      exerciseCount,
      estimatedMins,
    } satisfies TemplateDragData,
  })

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    // Keep a stable placeholder while the DragOverlay renders the ghost
    opacity:  isDragging ? 0.4 : 1,
    cursor:   isDragging ? 'grabbing' : 'grab',
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={cn(
        'group select-none rounded-lg border bg-zinc-800 px-3 py-2.5 transition-colors',
        isDragging
          ? 'border-indigo-500/30'
          : 'border-zinc-700 hover:border-indigo-500/70 hover:bg-zinc-700/60',
      )}
    >
      <p className="truncate text-sm font-medium text-zinc-100">{name}</p>
      <div className="mt-1 flex items-center gap-2">
        <Badge
          variant="secondary"
          className="h-4 bg-zinc-700 px-1.5 text-[10px] text-zinc-400"
        >
          {exerciseCount} {exerciseCount === 1 ? 'exercise' : 'exercises'}
        </Badge>
        {estimatedMins != null && (
          <Badge
            variant="secondary"
            className="h-4 bg-zinc-700 px-1.5 text-[10px] text-zinc-400"
          >
            ~{estimatedMins}&thinsp;min
          </Badge>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Palette container
// ---------------------------------------------------------------------------

interface TemplatePaletteProps {
  className?: string
}

export function TemplatePalette({ className }: TemplatePaletteProps) {
  const [search, setSearch] = useState('')
  const { data: templates, isLoading, isError } = useWorkoutTemplates()

  const filtered = (templates ?? []).filter(t =>
    t.name.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <aside
      className={cn(
        'flex h-full w-64 shrink-0 flex-col gap-3 border-r border-zinc-800 bg-zinc-950 px-3 py-4',
        className,
      )}
    >
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Templates
        </h2>
        <span className="text-xs text-zinc-600">drag to assign</span>
      </div>

      {/* Search */}
      <input
        type="search"
        placeholder="Search…"
        value={search}
        onChange={e => setSearch(e.target.value)}
        className={cn(
          'w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5',
          'text-sm text-zinc-100 placeholder:text-zinc-600',
          'focus:outline-none focus:ring-1 focus:ring-indigo-500',
        )}
      />

      {/* List */}
      <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto pb-2 pr-0.5">
        {isLoading &&
          Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg bg-zinc-800" />
          ))}

        {isError && (
          <p className="px-1 text-xs text-red-400">Failed to load templates.</p>
        )}

        {!isLoading && filtered.length === 0 && (
          <p className="px-1 text-xs text-zinc-600">No templates found.</p>
        )}

        {filtered.map(t => (
          <TemplatePaletteCard
            key={t.id}
            id={t.id}
            name={t.name}
            exerciseCount={t.exercise_count}
            estimatedMins={t.estimated_duration_minutes}
          />
        ))}
      </div>
    </aside>
  )
}
