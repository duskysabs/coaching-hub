'use client'

// =============================================================================
// PhotoUploadSlot
// A single upload zone for one (date, slot) pair.
// Shows the current photo (signed URL) when one exists, or a dashed
// drag-and-drop target when empty.
//
// Upload flow:
//   1. User drags/selects a file → local preview appears immediately
//   2. Mutation uploads to Supabase Storage + saves DB row
//   3. TanStack Query invalidation causes the slot to re-render with the
//      persistent signed URL
// =============================================================================

import React, { useRef, useState, useCallback } from 'react'
import { UploadCloud, X, Loader2, Camera }        from 'lucide-react'
import { useUploadProgressPhoto, useDeleteProgressPhoto } from '@/hooks/use-progress'
import { cn }         from '@/lib/utils'
import type { PhotoSlot, ProgressPhoto } from '@/types'

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface PhotoUploadSlotProps {
  /** Existing photo metadata row, if one exists for this slot + date */
  photo:      ProgressPhoto | null
  /** Pre-generated signed URL for `photo.storage_path` (passed from parent) */
  signedUrl:  string | null
  date:       string      // YYYY-MM-DD
  slot:       PhotoSlot
  profileId:  string      // auth.uid()
  clientId:   string      // clients.id
  label:      string      // "Front" | "Side" | "Back"
  readOnly?:  boolean
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PhotoUploadSlot({
  photo,
  signedUrl,
  date,
  slot,
  profileId,
  clientId,
  label,
  readOnly = false,
}: PhotoUploadSlotProps) {
  const inputRef                   = useRef<HTMLInputElement>(null)
  const [localPreview, setPreview] = useState<string | null>(null)
  const [dragOver, setDragOver]    = useState(false)

  const upload = useUploadProgressPhoto()
  const remove = useDeleteProgressPhoto()

  // The displayed image: local preview (uploading) → signed URL (persisted) → null (empty)
  const displayUrl  = localPreview ?? signedUrl
  const isUploading = upload.isPending
  const isDeleting  = remove.isPending

  // ── Handle file selection ────────────────────────────────────────────────
  const handleFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) return

      // Show local preview immediately
      const reader = new FileReader()
      reader.onload = e => setPreview(e.target?.result as string)
      reader.readAsDataURL(file)

      upload.mutate(
        { file, date, slot, profileId, clientId },
        {
          onSuccess: () => setPreview(null),
          onError:   () => setPreview(null),
        },
      )
    },
    [upload, date, slot, profileId, clientId],
  )

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
    e.target.value = ''  // allow re-uploading the same file
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleFile(file)
  }

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(true)
  }

  const handleDelete = () => {
    if (!photo) return
    remove.mutate({
      photoId:     photo.id,
      storagePath: photo.storage_path,
      bucket:      photo.storage_bucket,
    })
  }

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-1.5">
      {/* Label */}
      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
        {label}
      </span>

      {/* Slot square */}
      <div
        className={cn(
          'group relative aspect-[3/4] w-full overflow-hidden rounded-xl border-2 transition-colors',
          displayUrl
            ? 'border-zinc-700'
            : dragOver
              ? 'border-indigo-500 bg-indigo-950/20'
              : 'border-dashed border-zinc-700 bg-zinc-900/50',
          !readOnly && !displayUrl && 'cursor-pointer hover:border-zinc-500 hover:bg-zinc-800/50',
        )}
        onDragOver={!readOnly ? onDragOver : undefined}
        onDragLeave={!readOnly ? () => setDragOver(false) : undefined}
        onDrop={!readOnly ? onDrop : undefined}
        onClick={!readOnly && !displayUrl ? () => inputRef.current?.click() : undefined}
        role={!readOnly && !displayUrl ? 'button' : undefined}
        tabIndex={!readOnly && !displayUrl ? 0 : undefined}
        onKeyDown={e => {
          if (!readOnly && !displayUrl && (e.key === 'Enter' || e.key === ' ')) {
            inputRef.current?.click()
          }
        }}
      >
        {/* ── Photo display ────────────────────────────────────────────── */}
        {displayUrl ? (
          <>
            <img
              src={displayUrl}
              alt={`${label} progress photo for ${date}`}
              className="h-full w-full object-cover"
              draggable={false}
            />

            {/* Hover overlay */}
            {!readOnly && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950/70 opacity-0 transition-opacity group-hover:opacity-100">
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); inputRef.current?.click() }}
                  className="flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Replace
                </button>
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); handleDelete() }}
                  disabled={isDeleting}
                  className="flex items-center gap-1.5 rounded-lg bg-red-900/50 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-900"
                >
                  <X className="h-3.5 w-3.5" />
                  {isDeleting ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            )}

            {/* Upload spinner overlay */}
            {isUploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/60">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
              </div>
            )}
          </>
        ) : (
          /* ── Empty state ─────────────────────────────────────────────── */
          <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
            {isUploading ? (
              <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
            ) : (
              <>
                <UploadCloud className={cn('h-8 w-8', dragOver ? 'text-indigo-400' : 'text-zinc-600')} />
                {!readOnly && (
                  <p className="text-[11px] text-zinc-600 leading-snug">
                    {dragOver ? 'Drop to upload' : 'Tap or drag photo'}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Error message */}
      {upload.isError && (
        <p className="text-[11px] text-red-400">{upload.error?.message}</p>
      )}

      {/* Hidden file input */}
      {!readOnly && (
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"    // prefer rear camera on mobile
          className="hidden"
          onChange={onInputChange}
          aria-label={`Upload ${label} photo`}
        />
      )}
    </div>
  )
}
