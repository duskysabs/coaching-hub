'use client'

// =============================================================================
// DayCell
// A single calendar slot in the program builder grid.
//
// Behaviours:
//   • Droppable — accepts a dragged template from the palette or another day
//   • Draggable — when a template is assigned, the chip itself can be dragged
//                 to another cell (moves the assignment)
//   • Clear button — removes the template (restores to "Rest" state)
// =============================================================================

import React                     from 'react'
import { useDroppable, useDraggable } from '@dnd-kit/core'
import { CSS }                   from '@dnd-kit/utilities'
import { X, Dumbbell }           from 'lucide-react'
import { cn }                    from '@/lib/utils'

// ---------------------------------------------------------------------------
// Drag data shape emitted when dragging FROM a cell
// (mirrors the palette shape so handleDragEnd can treat both the same)
// ---------------------------------------------------------------------------

export interface DayCellDragData {
  source:           'cell'
  templateId:       string
  templateName:     string
  exerciseCount:    number
  estimatedMins:    number | null
  sourceWeekId:     string
  sourceDayNumber:  number
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface DayCellProps {
  weekId:        string
  dayNumber:     number
  dayLabel:      string              // "Mon" | "Tue" | …
  templateId:    string | null
  templateName:  string | null
  exerciseCount: number
  estimatedMins: number | null
  isRestDay:     boolean
  isSaving:      boolean
  onClear:       (weekId: string, dayNumber: number) => void
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function DayCell({
  weekId,
  dayNumber,
  dayLabel,
  templateId,
  templateName,
  exerciseCount,
  estimatedMins,
  isRestDay,
  isSaving,
  onClear,
}: DayCellProps) {
  // ── Drop target ────────────────────────────────────────────────────────────
  const droppableId = `${weekId}_${dayNumber}`

  const {
    setNodeRef: setDropRef,
    isOver,
  } = useDroppable({
    id:   droppableId,
    data: { weekId, dayNumber, type: 'day-cell' },
  })

  // ── Draggable source (only when a template is assigned) ──────────────────
  const draggableId = `cell-${weekId}-${dayNumber}`

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    transform,
    isDragging,
  } = useDraggable({
    id:       draggableId,
    disabled: !templateId,
    data: {
      source:          'cell',
      templateId:      templateId  ?? '',
      templateName:    templateName ?? '',
      exerciseCount,
      estimatedMins,
      sourceWeekId:    weekId,
      sourceDayNumber: dayNumber,
    } satisfies DayCellDragData,
  })

  // When this cell is actively being dragged we hide it (the DragOverlay
  // renders the floating ghost copy)
  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity:   isDragging ? 0 : 1,
  }

  // ── Ref merger — cell needs to be both draggable and droppable ────────────
  const setRef = (el: HTMLDivElement | null) => {
    setDropRef(el)
    setDragRef(el)
  }

  const isEmpty = !templateId || isRestDay

  return (
    <div
      ref={setRef}
      style={style}
      {...(templateId ? listeners : {})}
      {...(templateId ? attributes : {})}
      className={cn(
        'group relative flex min-h-[72px] flex-col rounded-lg border p-2 transition-all duration-150',
        // Base state
        isEmpty
          ? 'border-zinc-800 bg-zinc-900/40'
          : 'border-zinc-700 bg-zinc-800/70',
        // Drop hover highlight
        isOver && isEmpty
          ? 'border-indigo-500 bg-indigo-950/40 ring-1 ring-indigo-500/40'
          : '',
        isOver && !isEmpty
          ? 'border-indigo-400 ring-1 ring-indigo-400/50'
          : '',
        // Saving
        isSaving ? 'animate-pulse' : '',
        // Cursor when draggable
        templateId ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
      )}
    >
      {/* Day label — top-left */}
      <span className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
        {dayLabel}
      </span>

      {/* Content */}
      {isEmpty ? (
        <div className="flex flex-1 items-center justify-center">
          {isOver ? (
            <Dumbbell className="h-4 w-4 text-indigo-400" />
          ) : (
            <span className="text-[11px] text-zinc-700">Rest</span>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between">
          <p className="line-clamp-2 text-[11px] font-medium leading-snug text-zinc-200">
            {templateName}
          </p>
          <div className="mt-1 flex items-center gap-1 text-[10px] text-zinc-500">
            <span>{exerciseCount} ex</span>
            {estimatedMins != null && <span>· ~{estimatedMins}m</span>}
          </div>
        </div>
      )}

      {/* Clear button — only shown when template is assigned */}
      {templateId && (
        <button
          type="button"
          onPointerDown={e => e.stopPropagation()} // prevent drag from firing
          onClick={e => {
            e.stopPropagation()
            onClear(weekId, dayNumber)
          }}
          aria-label={`Remove ${templateName} from ${dayLabel}`}
          className={cn(
            'absolute right-1 top-1 flex h-4 w-4 items-center justify-center',
            'rounded-full bg-zinc-700 text-zinc-400 opacity-0 transition-opacity',
            'hover:bg-red-900 hover:text-red-300',
            'group-hover:opacity-100',
          )}
        >
          <X className="h-2.5 w-2.5" />
        </button>
      )}

      {/* Saving spinner ring */}
      {isSaving && (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-zinc-900/60">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
        </div>
      )}
    </div>
  )
}
