'use client'

// =============================================================================
// ProgramBuilderBoard
//
// The main drag-and-drop calendar grid for the Program Builder feature.
//
// Layout:
//   ┌──────────────────────────────────────────────────────┐
//   │  TemplatePalette  │       Weekly Calendar Grid       │
//   │  (left sidebar)   │  Week 1 │ Mon │ Tue │ … │ Sun   │
//   │                   │  Week 2 │  …                     │
//   └──────────────────────────────────────────────────────┘
//
// State:
//   Local React state mirrors the DB structure.  Each drag-end triggers an
//   optimistic local update THEN fires the updateProgramDay server action via
//   TanStack Query mutation.  Rollback is handled by the mutation's onError.
//
// Snapshot isolation:
//   This component only mutates program_days.template_id.  The immutable
//   ProgramSnapshot is created separately by assignProgramToClient(), which
//   deep-copies the entire program tree at assignment time.
// =============================================================================

import React, { useCallback, useId, useMemo, useState } from 'react'
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'

import { TemplatePalette }   from './template-palette'
import { DayCell }           from './day-cell'
import { useUpdateProgramDay } from '@/hooks/use-clients'
import { cn }                from '@/lib/utils'
import { Badge }             from '@/components/ui/badge'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

interface DayCellState {
  id:            string | null   // program_days.id (null = pre-save placeholder)
  dayNumber:     number           // 1–7
  templateId:    string | null
  templateName:  string | null
  exerciseCount: number
  estimatedMins: number | null
  isRestDay:     boolean
  isSaving:      boolean
}

interface WeekState {
  id:         string
  weekNumber: number
  name:       string | null
  days:       DayCellState[]
}

interface ActiveDragItem {
  id:            string
  templateId:    string
  templateName:  string
  exerciseCount: number
  estimatedMins: number | null
}

// ---------------------------------------------------------------------------
// Builder header row (week label + day column headers)
// ---------------------------------------------------------------------------

function GridHeader() {
  return (
    <div className="mb-1 grid grid-cols-[4rem_repeat(7,1fr)] gap-1 px-1">
      <div />
      {DAY_LABELS.map(d => (
        <div
          key={d}
          className="text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
        >
          {d}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Props — receives server-fetched data; manages client state from there
// ---------------------------------------------------------------------------

interface ProgramBuilderBoardProps {
  programId:   string
  programName: string
  initialWeeks: Array<{
    id:          string
    week_number: number
    name:        string | null
    notes:       string | null
    program_days: Array<{
      id:           string
      day_number:   number
      name:         string | null
      is_rest_day:  boolean
      notes:        string | null
      template_id:  string | null
      workout_templates: {
        id:                         string
        name:                       string
        estimated_duration_minutes: number | null
        template_exercises:         { id: string }[]
      } | null
    }>
  }>
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ProgramBuilderBoard({
  programId,
  programName,
  initialWeeks,
}: ProgramBuilderBoardProps) {
  const dndContextId = useId()

  // ── Initialise local state from server data ───────────────────────────────
  const [weeks, setWeeks] = useState<WeekState[]>(() =>
    initialWeeks
      .slice()
      .sort((a, b) => a.week_number - b.week_number)
      .map(w => ({
        id:         w.id,
        weekNumber: w.week_number,
        name:       w.name,
        days:       Array.from({ length: 7 }, (_, i) => {
          const dayNum = i + 1
          const dbDay  = w.program_days.find(d => d.day_number === dayNum)
          return {
            id:            dbDay?.id ?? null,
            dayNumber:     dayNum,
            templateId:    dbDay?.template_id ?? null,
            templateName:  dbDay?.workout_templates?.name ?? null,
            exerciseCount: dbDay?.workout_templates?.template_exercises?.length ?? 0,
            estimatedMins: dbDay?.workout_templates?.estimated_duration_minutes ?? null,
            isRestDay:     dbDay ? dbDay.is_rest_day : true,
            isSaving:      false,
          }
        }),
      })),
  )

  // ── Active drag item (for DragOverlay) ────────────────────────────────────
  const [activeDrag, setActiveDrag] = useState<ActiveDragItem | null>(null)

  // ── TanStack Query mutation ───────────────────────────────────────────────
  const updateDay = useUpdateProgramDay(programId)

  // ── dnd-kit sensors ───────────────────────────────────────────────────────
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },   // 8 px before drag starts
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  // ── Helper: extract template data from drag event ─────────────────────────
  function extractTemplateDragData(event: DragStartEvent | DragEndEvent | DragOverEvent) {
    const d = event.active.data.current as any
    return {
      templateId:    d?.templateId    as string | undefined,
      templateName:  d?.templateName  as string | undefined,
      exerciseCount: d?.exerciseCount as number ?? 0,
      estimatedMins: d?.estimatedMins as number | null ?? null,
      source:        d?.source        as 'palette' | 'cell' | undefined,
      sourceWeekId:  d?.sourceWeekId  as string | undefined,
      sourceDayNum:  d?.sourceDayNumber as number | undefined,
    }
  }

  // ── onDragStart ───────────────────────────────────────────────────────────
  const handleDragStart = useCallback((event: DragStartEvent) => {
    const { templateId, templateName, exerciseCount, estimatedMins } =
      extractTemplateDragData(event)

    if (!templateId) return
    setActiveDrag({
      id:            String(event.active.id),
      templateId,
      templateName:  templateName ?? '',
      exerciseCount,
      estimatedMins,
    })
  }, [])

  // ── onDragCancel ─────────────────────────────────────────────────────────
  const handleDragCancel = useCallback(() => setActiveDrag(null), [])

  // ── onDragEnd ─────────────────────────────────────────────────────────────
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveDrag(null)

      const { over, active } = event
      if (!over) return

      const { templateId, templateName, exerciseCount, estimatedMins, source, sourceWeekId, sourceDayNum } =
        extractTemplateDragData(event)

      if (!templateId || !templateName) return

      // Parse target from the droppable id: "${weekId}_${dayNumber}"
      const [targetWeekId, targetDayStr] = String(over.id).split('_')
      const targetDayNum = parseInt(targetDayStr, 10)

      if (!targetWeekId || isNaN(targetDayNum)) return

      // No-op: dropped back onto the same cell it came from
      if (source === 'cell' && sourceWeekId === targetWeekId && sourceDayNum === targetDayNum) return

      // ── Optimistic local state update ───────────────────────────────────
      setWeeks(prev =>
        prev.map(week => {
          let days = week.days

          // If dragging from another cell, clear the source
          if (source === 'cell' && week.id === sourceWeekId) {
            days = days.map(d =>
              d.dayNumber === sourceDayNum
                ? { ...d, templateId: null, templateName: null, exerciseCount: 0, estimatedMins: null, isRestDay: true, isSaving: true }
                : d,
            )
          }

          // Set the target cell
          if (week.id === targetWeekId) {
            days = days.map(d =>
              d.dayNumber === targetDayNum
                ? { ...d, templateId, templateName, exerciseCount, estimatedMins, isRestDay: false, isSaving: true }
                : d,
            )
          }

          return { ...week, days }
        }),
      )

      // ── Persist target ───────────────────────────────────────────────────
      updateDay.mutate(
        {
          program_week_id: targetWeekId,
          day_number:      targetDayNum,
          template_id:     templateId,
          template_name:   templateName,
        },
        {
          onSettled: () =>
            setWeeks(prev =>
              prev.map(week => ({
                ...week,
                days: week.days.map(d =>
                  d.dayNumber === targetDayNum && week.id === targetWeekId
                    ? { ...d, isSaving: false }
                    : d,
                ),
              })),
            ),
        },
      )

      // ── Persist source clear (if moved from another cell) ─────────────
      if (source === 'cell' && sourceWeekId && sourceDayNum != null) {
        updateDay.mutate(
          {
            program_week_id: sourceWeekId,
            day_number:      sourceDayNum,
            template_id:     null,
            template_name:   null,
          },
          {
            onSettled: () =>
              setWeeks(prev =>
                prev.map(week => ({
                  ...week,
                  days: week.days.map(d =>
                    d.dayNumber === sourceDayNum && week.id === sourceWeekId
                      ? { ...d, isSaving: false }
                      : d,
                  ),
                })),
              ),
          },
        )
      }
    },
    [updateDay],
  )

  // ── Clear a cell (remove template, restore to rest) ───────────────────────
  const handleClear = useCallback(
    (weekId: string, dayNumber: number) => {
      setWeeks(prev =>
        prev.map(week => ({
          ...week,
          days: week.days.map(d =>
            d.dayNumber === dayNumber && week.id === weekId
              ? { ...d, templateId: null, templateName: null, exerciseCount: 0, estimatedMins: null, isRestDay: true, isSaving: true }
              : d,
          ),
        })),
      )

      updateDay.mutate(
        {
          program_week_id: weekId,
          day_number:      dayNumber,
          template_id:     null,
          template_name:   null,
        },
        {
          onSettled: () =>
            setWeeks(prev =>
              prev.map(week => ({
                ...week,
                days: week.days.map(d =>
                  d.dayNumber === dayNumber && week.id === weekId
                    ? { ...d, isSaving: false }
                    : d,
                ),
              })),
            ),
        },
      )
    },
    [updateDay],
  )

  // ── Computed totals for toolbar ────────────────────────────────────────────
  const { totalSlots, assignedSlots } = useMemo(() => {
    let total    = 0
    let assigned = 0
    for (const w of weeks) {
      for (const d of w.days) {
        total++
        if (!d.isRestDay && d.templateId) assigned++
      }
    }
    return { totalSlots: total, assignedSlots: assigned }
  }, [weeks])

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <DndContext
      id={dndContextId}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragCancel={handleDragCancel}
      onDragEnd={handleDragEnd}
    >
      <div className="flex h-full min-h-0 overflow-hidden">
        {/* ── Sidebar palette ─────────────────────────────────────────────── */}
        <TemplatePalette />

        {/* ── Main grid area ───────────────────────────────────────────────── */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Toolbar */}
          <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950 px-4 py-3">
            <div>
              <h1 className="text-base font-semibold text-zinc-100">{programName}</h1>
              <p className="text-xs text-zinc-500">
                {weeks.length} {weeks.length === 1 ? 'week' : 'weeks'} ·{' '}
                {assignedSlots}/{totalSlots} sessions assigned
              </p>
            </div>
            <Badge
              variant="secondary"
              className={cn(
                'bg-zinc-800 text-zinc-300',
                updateDay.isPending && 'animate-pulse',
              )}
            >
              {updateDay.isPending ? 'Saving…' : 'Auto-saved'}
            </Badge>
          </div>

          {/* Scrollable grid */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            <GridHeader />

            <div className="flex flex-col gap-2">
              {weeks.map(week => (
                <div
                  key={week.id}
                  className="grid grid-cols-[4rem_repeat(7,1fr)] items-start gap-1"
                >
                  {/* Week label */}
                  <div className="flex h-[72px] items-center justify-center">
                    <span className="text-center text-xs font-semibold leading-tight text-zinc-500">
                      Wk<br />
                      <span className="text-lg font-bold text-zinc-400">
                        {week.weekNumber}
                      </span>
                    </span>
                  </div>

                  {/* 7 day cells */}
                  {week.days.map(day => (
                    <DayCell
                      key={`${week.id}-${day.dayNumber}`}
                      weekId={week.id}
                      dayNumber={day.dayNumber}
                      dayLabel={DAY_LABELS[day.dayNumber - 1]}
                      templateId={day.templateId}
                      templateName={day.templateName}
                      exerciseCount={day.exerciseCount}
                      estimatedMins={day.estimatedMins}
                      isRestDay={day.isRestDay}
                      isSaving={day.isSaving}
                      onClear={handleClear}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── DragOverlay — floating ghost while dragging ────────────────────── */}
      <DragOverlay dropAnimation={{ duration: 150, easing: 'cubic-bezier(0.18,0.67,0.6,1.22)' }}>
        {activeDrag ? (
          <div className="w-40 select-none rounded-lg border border-indigo-500 bg-zinc-800 px-3 py-2.5 shadow-xl ring-1 ring-indigo-500/40">
            <p className="truncate text-sm font-semibold text-zinc-100">
              {activeDrag.templateName}
            </p>
            <div className="mt-1 flex items-center gap-1 text-[10px] text-zinc-400">
              <span>{activeDrag.exerciseCount} ex</span>
              {activeDrag.estimatedMins != null && (
                <span>· ~{activeDrag.estimatedMins}m</span>
              )}
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
