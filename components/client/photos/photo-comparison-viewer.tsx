'use client'

// =============================================================================
// PhotoComparisonViewer
// Side-by-side "before / after" photo comparison with a draggable reveal
// divider.  Uses Pointer Events for accurate touch + mouse support.
//
// Layout:
//   ┌────────────────────────────────────────────┐
//   │  [Before: Jan 1 2026] [After: Jun 1 2026]  │  ← date selectors
//   │  [Front]  [Side]  [Back]                   │  ← slot tabs
//   │ ┌─────────────────────────────────────────┐│
//   │ │ BEFORE  ┃  AFTER                        ││  ← comparison canvas
//   │ │         ┃                               ││
//   │ └─────────┸───────────────────────────────┘│
//   └────────────────────────────────────────────┘
//
// The divider can be dragged horizontally.  The "before" image is clipped to
// the left of the divider; the "after" image fills the full width underneath.
// Both images maintain a 3:4 portrait aspect ratio, consistent with body
// composition photos.
// =============================================================================

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
}                              from 'react'
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import { useProgressPhotos, useBatchSignedUrls } from '@/hooks/use-progress'
import type { PhotoSlot, ProgressPhoto }         from '@/types'
import { cn }                                    from '@/lib/utils'

// ---------------------------------------------------------------------------
// Slot config
// ---------------------------------------------------------------------------

const SLOTS: { key: PhotoSlot; label: string }[] = [
  { key: 'front', label: 'Front' },
  { key: 'side',  label: 'Side'  },
  { key: 'back',  label: 'Back'  },
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPhotoForDate(
  photos: ProgressPhoto[],
  date: string,
  slot: PhotoSlot,
): ProgressPhoto | null {
  return photos.find(p => p.date === date && p.slot === slot) ?? null
}

function getUniqueDates(photos: ProgressPhoto[], slot: PhotoSlot): string[] {
  return [
    ...new Set(
      photos
        .filter(p => p.slot === slot)
        .map(p => p.date)
        .sort((a, b) => b.localeCompare(a)),  // descending — newest first
    ),
  ]
}

function formatDateFull(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

// ---------------------------------------------------------------------------
// Date selector dropdown
// ---------------------------------------------------------------------------

function DateSelector({
  label,
  dates,
  value,
  onChange,
}: {
  label:    string
  dates:    string[]
  value:    string | null
  onChange: (date: string) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</span>
      <select
        value={value ?? ''}
        onChange={e => onChange(e.target.value)}
        className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      >
        <option value="" disabled>
          — Select date —
        </option>
        {dates.map(d => (
          <option key={d} value={d}>
            {formatDateFull(d)}
          </option>
        ))}
      </select>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Photo placeholder
// ---------------------------------------------------------------------------

function PhotoPlaceholder({ message }: { message: string }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-zinc-900 text-center">
      <ImageOff className="h-10 w-10 text-zinc-700" />
      <p className="text-xs text-zinc-600">{message}</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Comparison canvas — the actual drag-reveal UI
// ---------------------------------------------------------------------------

function ComparisonCanvas({
  beforeUrl,
  afterUrl,
  beforeLabel,
  afterLabel,
}: {
  beforeUrl:   string | null
  afterUrl:    string | null
  beforeLabel: string
  afterLabel:  string
}) {
  const containerRef  = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(50)          // 0–100 %
  const isDragging    = useRef(false)

  const clampPos = (raw: number) => Math.min(95, Math.max(5, raw))

  const updatePos = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    setPos(clampPos(((clientX - rect.left) / rect.width) * 100))
  }, [])

  // ── Pointer event handlers ────────────────────────────────────────────────
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDragging.current = true
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging.current) return
    updatePos(e.clientX)
  }

  const onPointerUp = () => { isDragging.current = false }

  return (
    <div
      className="relative w-full select-none overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
      style={{ aspectRatio: '3/4' }}
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
    >
      {/* ── After image (full width, rendered underneath) ──────────────── */}
      <div className="absolute inset-0">
        {afterUrl ? (
          <img
            src={afterUrl}
            alt={afterLabel}
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <PhotoPlaceholder message="No photo for this date" />
        )}
      </div>

      {/* ── Before image (clipped to left of divider) ──────────────────── */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ width: `${pos}%` }}
      >
        {beforeUrl ? (
          <div className="absolute inset-y-0 left-0" style={{ width: `${100 / (pos / 100)}%` }}>
            <img
              src={beforeUrl}
              alt={beforeLabel}
              className="h-full w-full object-cover"
              draggable={false}
            />
          </div>
        ) : (
          <div className="absolute inset-y-0 left-0" style={{ width: `${100 / (pos / 100)}%` }}>
            <PhotoPlaceholder message="No photo for this date" />
          </div>
        )}
      </div>

      {/* ── Divider ─────────────────────────────────────────────────────── */}
      <div
        className="absolute inset-y-0 z-10 flex cursor-col-resize flex-col items-center"
        style={{ left: `${pos}%`, transform: 'translateX(-50%)' }}
      >
        {/* Line */}
        <div className="h-full w-px bg-white/70 shadow-[0_0_4px_rgba(0,0,0,0.8)]" />

        {/* Handle knob */}
        <div
          className={cn(
            'absolute top-1/2 -translate-y-1/2',
            'flex h-8 w-8 items-center justify-center rounded-full',
            'bg-white/90 shadow-lg backdrop-blur-sm',
          )}
        >
          <ChevronLeft  className="h-3 w-3 text-zinc-700" />
          <ChevronRight className="h-3 w-3 text-zinc-700" />
        </div>
      </div>

      {/* ── Corner labels ───────────────────────────────────────────────── */}
      <div className="pointer-events-none absolute inset-0 flex justify-between p-3">
        <span className="rounded-md bg-zinc-950/70 px-2 py-0.5 text-[11px] font-semibold text-zinc-300 backdrop-blur-sm">
          {beforeLabel}
        </span>
        <span className="rounded-md bg-zinc-950/70 px-2 py-0.5 text-[11px] font-semibold text-zinc-300 backdrop-blur-sm">
          {afterLabel}
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface PhotoComparisonViewerProps {
  className?: string
}

export function PhotoComparisonViewer({ className }: PhotoComparisonViewerProps) {
  const { data: photos, isLoading } = useProgressPhotos()

  const [activeSlot, setActiveSlot]     = useState<PhotoSlot>('front')
  const [beforeDate, setBeforeDate]     = useState<string | null>(null)
  const [afterDate, setAfterDate]       = useState<string | null>(null)

  // All dates that have a photo for the active slot
  const datesWithPhotos = useMemo(
    () => getUniqueDates(photos ?? [], activeSlot),
    [photos, activeSlot],
  )

  // Auto-select dates when slot changes or photos load
  useEffect(() => {
    if (datesWithPhotos.length >= 2) {
      setAfterDate(datesWithPhotos[0])                            // newest = after
      setBeforeDate(datesWithPhotos[datesWithPhotos.length - 1]) // oldest = before
    } else if (datesWithPhotos.length === 1) {
      setAfterDate(datesWithPhotos[0])
      setBeforeDate(null)
    } else {
      setBeforeDate(null)
      setAfterDate(null)
    }
  }, [activeSlot, datesWithPhotos])

  // Find the photo metadata rows for the selected dates
  const beforePhoto = beforeDate ? getPhotoForDate(photos ?? [], beforeDate, activeSlot) : null
  const afterPhoto  = afterDate  ? getPhotoForDate(photos ?? [], afterDate,  activeSlot) : null

  // Batch-request signed URLs for both paths
  const { data: signedUrls } = useBatchSignedUrls([
    beforePhoto?.storage_path,
    afterPhoto?.storage_path,
  ])

  const beforeUrl = beforePhoto?.storage_path ? signedUrls?.[beforePhoto.storage_path] ?? null : null
  const afterUrl  = afterPhoto?.storage_path  ? signedUrls?.[afterPhoto.storage_path]  ?? null : null

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {/* ── Slot tabs ─────────────────────────────────────────────────── */}
      <div
        role="tablist"
        className="inline-flex self-start rounded-lg border border-zinc-700 bg-zinc-900 p-0.5"
      >
        {SLOTS.map(s => (
          <button
            key={s.key}
            role="tab"
            aria-selected={activeSlot === s.key}
            onClick={() => setActiveSlot(s.key)}
            className={cn(
              'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              activeSlot === s.key
                ? 'bg-zinc-700 text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300',
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex aspect-[3/4] items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
        </div>
      ) : datesWithPhotos.length === 0 ? (
        <div className="flex aspect-[3/4] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-700 bg-zinc-900 text-center">
          <ImageOff className="h-12 w-12 text-zinc-700" />
          <p className="text-sm font-medium text-zinc-500">No photos yet</p>
          <p className="text-xs text-zinc-600">Upload progress photos to compare them here.</p>
        </div>
      ) : (
        <>
          {/* ── Date selectors ─────────────────────────────────────────── */}
          <div className="grid grid-cols-2 gap-3">
            <DateSelector
              label="Before"
              dates={datesWithPhotos}
              value={beforeDate}
              onChange={setBeforeDate}
            />
            <DateSelector
              label="After"
              dates={datesWithPhotos}
              value={afterDate}
              onChange={setAfterDate}
            />
          </div>

          {/* ── Canvas ────────────────────────────────────────────────── */}
          <ComparisonCanvas
            beforeUrl={beforeUrl}
            afterUrl={afterUrl}
            beforeLabel={beforeDate ? formatDateFull(beforeDate) : 'Before'}
            afterLabel={afterDate  ? formatDateFull(afterDate)  : 'After'}
          />

          <p className="text-center text-[11px] text-zinc-600">
            Drag the divider left or right to reveal each photo
          </p>
        </>
      )}
    </div>
  )
}
