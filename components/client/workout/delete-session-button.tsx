'use client'

import { useState, useTransition } from 'react'
import { Trash2, AlertTriangle, Loader2 } from 'lucide-react'
import { deleteWorkoutSession } from '@/actions/workout.actions'

interface Props {
  sessionId: string
}

export function DeleteSessionButton({ sessionId }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleDelete() {
    setError(null)
    startTransition(async () => {
      const result = await deleteWorkoutSession(sessionId)
      if (result.error) {
        setError(result.error)
        setConfirming(false)
      }
      // On success the server revalidates the page — no redirect needed
    })
  }

  if (confirming) {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        {error && (
          <span className="flex items-center gap-1 text-[10px] text-red-400">
            <AlertTriangle className="h-3 w-3" /> {error}
          </span>
        )}
        <span className="text-[11px] text-zinc-500">Delete?</span>
        <button
          onClick={handleDelete}
          disabled={isPending}
          className="rounded-md border border-red-800/60 bg-red-950/40 px-2 py-0.5 text-[11px] font-medium text-red-400 transition-colors hover:bg-red-900/40 disabled:opacity-50"
        >
          {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Yes'}
        </button>
        <button
          onClick={() => { setConfirming(false); setError(null) }}
          disabled={isPending}
          className="rounded-md border border-zinc-700 px-2 py-0.5 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          No
        </button>
      </div>
    )
  }

  return (
    <button
      onClick={() => setConfirming(true)}
      className="shrink-0 rounded-md p-1.5 text-zinc-700 transition-colors hover:text-red-400"
      aria-label="Delete session"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  )
}
