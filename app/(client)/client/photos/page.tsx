'use client'

// =============================================================================
// Photos Page  —  /client/photos
// Client Component: needs auth.uid() + clients.id for upload.
// Two panels:
//   1. Upload panel  — Front / Side / Back slots for a selected date
//   2. Comparison panel — drag-divider before/after viewer
// =============================================================================

import React, { useState } from 'react'
import { useRouter }        from 'next/navigation'
import { createClient }     from '@/lib/supabase/client'
import { useQuery }         from '@tanstack/react-query'
import { PhotoUploadSlot }  from '@/components/client/photos/photo-upload-slot'
import { PhotoComparisonViewer } from '@/components/client/photos/photo-comparison-viewer'
import { useProgressPhotos, useBatchSignedUrls } from '@/hooks/use-progress'
import type { PhotoSlot, ProgressPhoto } from '@/types'
import { cn }               from '@/lib/utils'
import { Camera, ArrowLeftRight, ChevronLeft, ChevronRight } from 'lucide-react'

// ---------------------------------------------------------------------------
// Slot config
// ---------------------------------------------------------------------------

const SLOTS: { key: PhotoSlot; label: string }[] = [
  { key: 'front', label: 'Front' },
  { key: 'side',  label: 'Side'  },
  { key: 'back',  label: 'Back'  },
]

// ---------------------------------------------------------------------------
// Date navigation — week picker (jumps by 1 day, shows YYYY-MM-DD)
// ---------------------------------------------------------------------------

function toISO(d: Date): string {
  return d.toISOString().split('T')[0]
}

function DateNav({
  value,
  onChange,
}: {
  value:    string
  onChange: (date: string) => void
}) {
  const prev = () => {
    const d = new Date(`${value}T12:00:00Z`)
    d.setDate(d.getDate() - 1)
    onChange(toISO(d))
  }
  const next = () => {
    const d = new Date(`${value}T12:00:00Z`)
    d.setDate(d.getDate() + 1)
    if (d <= new Date()) onChange(toISO(d))
  }
  const label = new Date(`${value}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short', month: 'long', day: 'numeric', year: 'numeric',
  })

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={prev}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
        aria-label="Previous day"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="min-w-[200px] text-center text-sm font-medium text-zinc-300">{label}</span>
      <button
        type="button"
        onClick={next}
        disabled={value >= toISO(new Date())}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-30"
        aria-label="Next day"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Inner content — needs profileId and clientId
// ---------------------------------------------------------------------------

function PhotosContent({
  profileId,
  clientId,
}: {
  profileId: string
  clientId:  string
}) {
  const [activePanel, setActivePanel] = useState<'upload' | 'compare'>('upload')
  const [date, setDate]               = useState(toISO(new Date()))

  const { data: allPhotos = [] } = useProgressPhotos()

  // Photos for the currently selected date
  const photosForDate: Record<PhotoSlot, ProgressPhoto | null> = {
    front: allPhotos.find(p => p.date === date && p.slot === 'front') ?? null,
    side:  allPhotos.find(p => p.date === date && p.slot === 'side')  ?? null,
    back:  allPhotos.find(p => p.date === date && p.slot === 'back')  ?? null,
  }

  // Batch signed URLs for all three slots
  const storagePaths = SLOTS.map(s => photosForDate[s.key]?.storage_path)
  const { data: signedUrls = {} } = useBatchSignedUrls(storagePaths)

  return (
    <div className="flex flex-col gap-6">
      {/* ── Panel toggle ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-0.5">
          <button
            onClick={() => setActivePanel('upload')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              activePanel === 'upload'
                ? 'bg-zinc-700 text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300',
            )}
          >
            <Camera className="h-4 w-4" />
            Upload
          </button>
          <button
            onClick={() => setActivePanel('compare')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              activePanel === 'compare'
                ? 'bg-zinc-700 text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300',
            )}
          >
            <ArrowLeftRight className="h-4 w-4" />
            Compare
          </button>
        </div>
      </div>

      {/* ── Upload panel ─────────────────────────────────────────────── */}
      {activePanel === 'upload' && (
        <div className="flex flex-col gap-4">
          <DateNav value={date} onChange={setDate} />
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            {SLOTS.map(s => (
              <PhotoUploadSlot
                key={s.key}
                photo={photosForDate[s.key]}
                signedUrl={
                  photosForDate[s.key]?.storage_path
                    ? signedUrls[photosForDate[s.key]!.storage_path] ?? null
                    : null
                }
                date={date}
                slot={s.key}
                profileId={profileId}
                clientId={clientId}
                label={s.label}
              />
            ))}
          </div>
          <p className="text-center text-xs text-zinc-600">
            Photos are stored privately and accessible only to you and your coach.
          </p>
        </div>
      )}

      {/* ── Comparison panel ─────────────────────────────────────────── */}
      {activePanel === 'compare' && (
        <PhotoComparisonViewer />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page shell — fetches identity then renders content
// ---------------------------------------------------------------------------

export default function PhotosPage() {
  const supabase = createClient()

  const { data: identity, isLoading, error } = useQuery({
    queryKey: ['client-identity'],
    queryFn:  async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      const { data: clientRow } = await supabase
        .from('clients')
        .select('id')
        .eq('profile_id', user.id)
        .single()

      if (!clientRow) throw new Error('Client record not found')

      return { profileId: user.id, clientId: clientRow.id }
    },
    retry: false,
  })

  const router = useRouter()

  if (error) {
    router.replace('/login?next=/client/photos')
    return null
  }

  return (
    <main className="min-h-screen bg-zinc-950">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        {/* ── Header ──────────────────────────────────────────────────── */}
        <div className="mb-8">
          <div className="flex items-center gap-2.5">
            <Camera className="h-6 w-6 text-indigo-400" />
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
              Progress Photos
            </h1>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Document your physique changes. Compare any two dates side by side.
          </p>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map(i => (
              <div
                key={i}
                className="aspect-[3/4] animate-pulse rounded-xl bg-zinc-800"
              />
            ))}
          </div>
        ) : identity ? (
          <PhotosContent profileId={identity.profileId} clientId={identity.clientId} />
        ) : null}
      </div>
    </main>
  )
}
