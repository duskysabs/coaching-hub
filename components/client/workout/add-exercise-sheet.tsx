'use client'

import { useState, useCallback, useDeferredValue } from 'react'
import { Search, Plus, Dumbbell }       from 'lucide-react'
import { useQuery }                     from '@tanstack/react-query'

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { Input }   from '@/components/ui/input'
import { Badge }   from '@/components/ui/badge'
import { Button }  from '@/components/ui/button'
import { cn }      from '@/lib/utils'

import { createClient }      from '@/lib/supabase/client'
import { useWorkoutSession } from '@/contexts/workout-session.context'
import type { Exercise }     from '@/types/database.types'

// ---------------------------------------------------------------------------
// Muscle-group filter chips
// ---------------------------------------------------------------------------

const MUSCLE_GROUPS = [
  'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps',
  'Legs', 'Glutes', 'Core', 'Calves', 'Full Body',
]

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface AddExerciseSheetProps {
  open:      boolean
  onClose:   () => void
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AddExerciseSheet({ open, onClose }: AddExerciseSheetProps) {
  const { dispatch }              = useWorkoutSession()
  const [searchRaw, setSearchRaw] = useState('')
  const [activeMG,  setActiveMG]  = useState<string | null>(null)
  const [adding,    setAdding]    = useState<string | null>(null)

  const search = useDeferredValue(searchRaw.trim().toLowerCase())

  // ── Fetch exercise library ─────────────────────────────────────────────────
  const supabase = createClient()

  const { data: exercises = [], isLoading } = useQuery<Exercise[]>({
    queryKey: ['exercises-library'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exercises')
        .select('id, name, muscle_groups, equipment, movement_pattern, thumbnail_url')
        .eq('is_archived', false)
        .order('name')

      if (error) throw new Error(error.message)
      return data ?? []
    },
    staleTime: 1000 * 60 * 10,
  })

  // ── Client-side filter ─────────────────────────────────────────────────────
  const filtered = exercises.filter(ex => {
    const matchesSearch = !search || ex.name.toLowerCase().includes(search)
    const matchesMG     = !activeMG || ex.muscle_groups.includes(activeMG)
    return matchesSearch && matchesMG
  })

  // ── Add to session ─────────────────────────────────────────────────────────
  const handleAdd = useCallback((exercise: Exercise) => {
    setAdding(exercise.id)
    dispatch({
      type:    'ADD_EXERCISE',
      payload: {
        id:            exercise.id,
        name:          exercise.name,
        muscle_groups: exercise.muscle_groups,
        equipment:     exercise.equipment ?? null,
      },
    })
    // Short delay so the user sees the "added" state before sheet closes
    setTimeout(() => {
      setAdding(null)
      onClose()
    }, 300)
  }, [dispatch, onClose])

  return (
    <Sheet open={open} onOpenChange={v => { if (!v) onClose() }}>
      <SheetContent
        side="bottom"
        className="flex max-h-[88svh] flex-col rounded-t-2xl border-zinc-800 bg-zinc-950 px-0 pb-safe-bottom"
      >
        <SheetHeader className="px-4 pb-2">
          <SheetTitle className="text-left text-white">Add Exercise</SheetTitle>
          <SheetDescription className="text-left text-zinc-500">
            Select from your coach&rsquo;s library
          </SheetDescription>
        </SheetHeader>

        {/* Search input */}
        <div className="relative px-4 pb-2">
          <Search className="absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <Input
            placeholder="Search exercises…"
            value={searchRaw}
            onChange={e => setSearchRaw(e.target.value)}
            className="border-zinc-700 bg-zinc-900 pl-9 text-white placeholder:text-zinc-600
                       focus-visible:ring-green-500"
            autoFocus
          />
        </div>

        {/* Muscle-group filter chips */}
        <div className="flex gap-2 overflow-x-auto px-4 pb-3 [&::-webkit-scrollbar]:hidden">
          <button
            onClick={() => setActiveMG(null)}
            className={cn(
              'shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors',
              !activeMG
                ? 'bg-green-500 text-black'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700',
            )}
          >
            All
          </button>
          {MUSCLE_GROUPS.map(mg => (
            <button
              key={mg}
              onClick={() => setActiveMG(prev => (prev === mg ? null : mg))}
              className={cn(
                'shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors',
                activeMG === mg
                  ? 'bg-green-500 text-black'
                  : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700',
              )}
            >
              {mg}
            </button>
          ))}
        </div>

        {/* Exercise list */}
        <div className="flex-1 overflow-y-auto px-4">
          {isLoading && (
            <div className="flex flex-col gap-2 pt-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-zinc-800" />
              ))}
            </div>
          )}

          {!isLoading && filtered.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-12 text-zinc-600">
              <Dumbbell className="h-8 w-8 opacity-40" />
              <p className="text-sm">No exercises found</p>
            </div>
          )}

          <div className="flex flex-col gap-2 pb-6">
            {filtered.map(exercise => {
              const isAdding = adding === exercise.id
              return (
                <button
                  key={exercise.id}
                  type="button"
                  onClick={() => handleAdd(exercise)}
                  disabled={!!adding}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left',
                    'transition-all duration-150 active:scale-[0.98]',
                    isAdding
                      ? 'border-green-500/50 bg-green-500/10'
                      : 'border-zinc-800 bg-zinc-900 hover:border-zinc-700 hover:bg-zinc-800',
                  )}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-800">
                    <Dumbbell className="h-5 w-5 text-zinc-500" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className={cn(
                      'truncate text-sm font-semibold',
                      isAdding ? 'text-green-400' : 'text-white',
                    )}>
                      {exercise.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {exercise.muscle_groups.slice(0, 3).map(mg => (
                        <span key={mg} className="text-[10px] text-zinc-500">
                          {mg}
                        </span>
                      ))}
                      {exercise.equipment && (
                        <span className="text-[10px] text-zinc-600">· {exercise.equipment}</span>
                      )}
                    </div>
                  </div>

                  <Plus
                    className={cn(
                      'h-5 w-5 shrink-0 transition-colors',
                      isAdding ? 'text-green-400' : 'text-zinc-600',
                    )}
                  />
                </button>
              )
            })}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
