'use client'

// =============================================================================
// Workout Logger  —  /client/workouts/log
// Full client-side workout session manager with:
//   • Local React Context (ActiveWorkout → Exercises → Sets)
//   • Inline "Last Session" reference labels via useExerciseLastSession
//   • Collapsible rest timer with countdown animation
//   • Client-side PR detection engine → sonner toast on new record
//   • Saves via saveWorkoutSession server action
// =============================================================================

import React, {
  createContext, useContext, useReducer, useRef,
  useState, useEffect, useCallback, useMemo,
  type Dispatch,
} from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import {
  Play, Square, Plus, Trash2, ChevronDown, ChevronUp,
  Check, CheckCircle2, Trophy, Clock, Dumbbell, RotateCcw, X, Loader2,
  Timer, AlertTriangle, Minus, Star,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useExerciseLastSession }    from '@/hooks/use-exercise-history'
import { useAllPersonalRecords }     from '@/hooks/use-personal-records'
import { useQueryClient }            from '@tanstack/react-query'
import type { SetType, RecordType }  from '@/types'
import type { SaveWorkoutSessionPayload } from '@/schemas/workout.schema'

// =============================================================================
// Types
// =============================================================================

export interface LiveSet {
  id:        string   // ephemeral client-side id
  setNumber: number
  setType:   SetType
  weightKg:  string   // kept as string for controlled inputs
  reps:      string
  rpe:       string
  notes:     string
  completed: boolean
  isPR:      boolean
}

export interface LiveExercise {
  id:         string   // ephemeral
  exerciseId: string
  name:       string
  position:   number
  sets:       LiveSet[]
  restSeconds: number | null
  collapsed:  boolean
}

export interface WorkoutState {
  phase:       'idle' | 'active' | 'saving' | 'done'
  name:        string
  startedAt:   string | null
  exercises:   LiveExercise[]
  // Rest timer
  restActive:      boolean
  restRemaining:   number   // seconds
  restTotal:       number
  restExerciseId:  string | null
}

// Serialisable description of a template exercise passed from the server
// page so the logger can pre-populate sets without a client-side fetch.
export interface InitialExercise {
  exerciseId:  string
  name:        string
  sets:        number
  reps:        string | null
  restSeconds: number | null
}

// =============================================================================
// Actions
// =============================================================================

type Action =
  | { type: 'START';        payload: { name: string } }
  | { type: 'ADD_EXERCISE'; payload: LiveExercise }
  | { type: 'REMOVE_EXERCISE'; id: string }
  | { type: 'TOGGLE_COLLAPSE'; id: string }
  | { type: 'ADD_SET';    exerciseId: string }
  | { type: 'REMOVE_SET'; exerciseId: string; setId: string }
  | { type: 'UPDATE_SET'; exerciseId: string; setId: string; patch: Partial<LiveSet> }
  | { type: 'MARK_PR';    exerciseId: string; setId: string }
  | { type: 'START_REST'; exerciseId: string; seconds: number }
  | { type: 'TICK_REST' }
  | { type: 'CANCEL_REST' }
  | { type: 'SET_PHASE'; phase: WorkoutState['phase'] }

// =============================================================================
// Reducer
// =============================================================================

function uid() {
  return Math.random().toString(36).slice(2, 11)
}

function makeSet(setNumber: number): LiveSet {
  return {
    id: uid(), setNumber, setType: 'normal',
    weightKg: '', reps: '', rpe: '', notes: '',
    completed: false, isPR: false,
  }
}

const initial: WorkoutState = {
  phase: 'idle', name: '', startedAt: null, exercises: [],
  restActive: false, restRemaining: 0, restTotal: 90,
  restExerciseId: null,
}

function reducer(state: WorkoutState, action: Action): WorkoutState {
  switch (action.type) {

    case 'START':
      return { ...state, phase: 'active', name: action.payload.name, startedAt: new Date().toISOString() }

    case 'ADD_EXERCISE':
      return { ...state, exercises: [...state.exercises, action.payload] }

    case 'REMOVE_EXERCISE':
      return { ...state, exercises: state.exercises.filter(e => e.id !== action.id) }

    case 'TOGGLE_COLLAPSE':
      return {
        ...state,
        exercises: state.exercises.map(e =>
          e.id === action.id ? { ...e, collapsed: !e.collapsed } : e,
        ),
      }

    case 'ADD_SET': {
      return {
        ...state,
        exercises: state.exercises.map(e => {
          if (e.id !== action.exerciseId) return e
          const next = makeSet(e.sets.length + 1)
          // Pre-fill from last set
          if (e.sets.length > 0) {
            const prev = e.sets[e.sets.length - 1]
            next.weightKg = prev.weightKg
            next.reps     = prev.reps
            next.rpe      = prev.rpe
          }
          return { ...e, sets: [...e.sets, next] }
        }),
      }
    }

    case 'REMOVE_SET':
      return {
        ...state,
        exercises: state.exercises.map(e => {
          if (e.id !== action.exerciseId) return e
          const filtered = e.sets.filter(s => s.id !== action.setId)
            .map((s, i) => ({ ...s, setNumber: i + 1 }))
          return { ...e, sets: filtered }
        }),
      }

    case 'UPDATE_SET':
      return {
        ...state,
        exercises: state.exercises.map(e => {
          if (e.id !== action.exerciseId) return e
          return {
            ...e,
            sets: e.sets.map(s =>
              s.id === action.setId ? { ...s, ...action.patch } : s,
            ),
          }
        }),
      }

    case 'MARK_PR':
      return {
        ...state,
        exercises: state.exercises.map(e => ({
          ...e,
          sets: e.sets.map(s =>
            e.id === action.exerciseId && s.id === action.setId ? { ...s, isPR: true } : s,
          ),
        })),
      }

    case 'START_REST':
      return {
        ...state,
        restActive: true,
        restRemaining: action.seconds,
        restTotal: action.seconds,
        restExerciseId: action.exerciseId,
      }

    case 'TICK_REST':
      if (state.restRemaining <= 1) {
        return { ...state, restActive: false, restRemaining: 0, restExerciseId: null }
      }
      return { ...state, restRemaining: state.restRemaining - 1 }

    case 'CANCEL_REST':
      return { ...state, restActive: false, restRemaining: 0, restExerciseId: null }

    case 'SET_PHASE':
      return { ...state, phase: action.phase }

    default:
      return state
  }
}

// =============================================================================
// Context
// =============================================================================

interface WorkoutCtx {
  state:    WorkoutState
  dispatch: Dispatch<Action>
}

const WorkoutContext = createContext<WorkoutCtx | null>(null)

function useWorkout(): WorkoutCtx {
  const ctx = useContext(WorkoutContext)
  if (!ctx) throw new Error('useWorkout must be used inside WorkoutLogger')
  return ctx
}

// =============================================================================
// PR Detection Engine
// =============================================================================

interface PRRecord { value: number; recordType: RecordType }

/** e1RM via Epley formula */
function estimated1RM(weight: number, reps: number): number {
  if (reps === 1) return weight
  return Math.round(weight * (1 + reps / 30) * 10) / 10
}

function detectPR(
  weightKg:     number,
  reps:         number,
  prsByType:    Map<RecordType, PRRecord>,
): RecordType[] {
  const broken: RecordType[] = []

  const existingWeight = prsByType.get('weight')
  if (!existingWeight || weightKg > existingWeight.value) broken.push('weight')

  if (reps === 1) {
    const existing1RM = prsByType.get('estimated_1rm')
    if (!existing1RM || weightKg > existing1RM.value) broken.push('estimated_1rm')
  } else {
    const e1rm        = estimated1RM(weightKg, reps)
    const existing1RM = prsByType.get('estimated_1rm')
    if (!existing1RM || e1rm > existing1RM.value) broken.push('estimated_1rm')
  }

  const vol          = weightKg * reps
  const existingVol  = prsByType.get('volume')
  if (!existingVol || vol > existingVol.value) broken.push('volume')

  return broken
}

// =============================================================================
// Rest Timer (collapsible, fixed bottom)
// =============================================================================

function RestTimerBar() {
  const { state, dispatch } = useWorkout()

  useEffect(() => {
    if (!state.restActive) return
    const id = setInterval(() => dispatch({ type: 'TICK_REST' }), 1000)
    return () => clearInterval(id)
  }, [state.restActive, dispatch])

  if (!state.restActive && state.restRemaining === 0) return null

  const pct  = state.restTotal > 0 ? (state.restRemaining / state.restTotal) * 100 : 0
  const mins = Math.floor(state.restRemaining / 60)
  const secs = state.restRemaining % 60

  return (
    <div className="fixed bottom-[72px] left-0 right-0 z-40 mx-4 mb-2">
      <div className="rounded-2xl border border-zinc-700/80 bg-zinc-900 px-4 py-3 shadow-xl shadow-black/50">
        <div className="flex items-center gap-3">
          <Timer className="h-4 w-4 shrink-0 text-indigo-400" />
          <div className="flex-1">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">Rest Timer</span>
              <span className={cn(
                'text-sm font-bold tabular-nums',
                state.restRemaining <= 10 ? 'text-red-400' : 'text-zinc-100',
              )}>
                {mins}:{String(secs).padStart(2, '0')}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-1000',
                  state.restRemaining <= 10 ? 'bg-red-500' : 'bg-indigo-500',
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <button
            onClick={() => dispatch({ type: 'CANCEL_REST' })}
            className="rounded-lg p-1 text-zinc-500 hover:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// Last Session label (per-set)
// =============================================================================

function LastSessionLabel({
  exerciseId,
  setIndex,
}: {
  exerciseId: string
  setIndex:   number
}) {
  const { data: lastSets, isLoading } = useExerciseLastSession(exerciseId)

  if (isLoading) return <span className="text-[10px] text-zinc-700">loading…</span>
  const s = lastSets?.[setIndex]
  if (!s) return <span className="text-[10px] text-zinc-700">No history</span>

  const parts: string[] = []
  if (s.weight_kg != null) parts.push(`${s.weight_kg}kg`)
  if (s.reps      != null) parts.push(`× ${s.reps}`)
  if (s.rpe       != null) parts.push(`@${s.rpe}`)

  return (
    <span className={cn(
      'text-[10px] tabular-nums',
      s.is_pr ? 'font-semibold text-amber-400' : 'text-zinc-600',
    )}>
      {s.is_pr && '🏆 '}
      Last: {parts.join(' ') || '—'}
    </span>
  )
}

// =============================================================================
// Set Row
// =============================================================================

function SetRow({
  exerciseId,
  liveExerciseId,
  set,
  setIndex,
  restSeconds,
}: {
  exerciseId:     string
  liveExerciseId: string
  set:            LiveSet
  setIndex:       number
  restSeconds:    number | null
}) {
  const { dispatch }           = useWorkout()
  const { data: allPRs = [] }  = useAllPersonalRecords()

  function updateField(field: keyof LiveSet, value: string | boolean) {
    dispatch({ type: 'UPDATE_SET', exerciseId: liveExerciseId, setId: set.id, patch: { [field]: value } })
  }

  function handleComplete() {
    const weight = parseFloat(set.weightKg)
    const reps   = parseInt(set.reps, 10)

    if (!isNaN(weight) && !isNaN(reps) && reps > 0) {
      // PR detection
      const prMap = new Map<RecordType, { value: number; recordType: RecordType }>()
      for (const pr of allPRs) {
        if (pr.exercise_id !== exerciseId) continue
        prMap.set(pr.record_type, { value: pr.value, recordType: pr.record_type })
      }
      const broken = detectPR(weight, reps, prMap)
      if (broken.length > 0) {
        dispatch({ type: 'MARK_PR', exerciseId: liveExerciseId, setId: set.id })
        toast(`New Personal Record! 🏆`, {
          description: `${weight}kg × ${reps} reps — ${broken.includes('estimated_1rm') ? `~${estimated1RM(weight, reps)}kg e1RM` : broken.join(', ')}`,
          duration: 5000,
          icon: <Trophy className="h-4 w-4 text-amber-400" />,
        })
      }
    }

    dispatch({ type: 'UPDATE_SET', exerciseId: liveExerciseId, setId: set.id, patch: { completed: true } })

    // Start rest timer after completing a set
    if (restSeconds && restSeconds > 0) {
      dispatch({ type: 'START_REST', exerciseId: liveExerciseId, seconds: restSeconds })
    }
  }

  const baseInput = cn(
    'w-full rounded-lg border bg-zinc-900 px-2 py-2.5 text-center text-sm font-medium',
    'text-zinc-100 placeholder:text-zinc-700 outline-none',
    'focus:border-indigo-500 transition-colors',
    set.completed ? 'border-zinc-800 opacity-60' : 'border-zinc-700 hover:border-zinc-600',
  )

  return (
    <div className={cn(
      'rounded-xl border p-3 transition-colors',
      set.completed
        ? 'border-emerald-900/40 bg-emerald-950/10'
        : set.isPR
          ? 'border-amber-700/50 bg-amber-950/10'
          : 'border-zinc-800/60 bg-zinc-900/30',
    )}>
      {/* Set header */}
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={cn(
            'flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold',
            set.completed ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400',
          )}>
            {set.setNumber}
          </span>
          {set.isPR && (
            <span className="flex items-center gap-0.5 rounded-full bg-amber-900/40 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
              <Trophy className="h-2.5 w-2.5" /> PR
            </span>
          )}
          <select
            value={set.setType}
            onChange={e => updateField('setType', e.target.value)}
            className="rounded-md border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-[10px] text-zinc-500 outline-none focus:border-indigo-500"
          >
            <option value="normal">Normal</option>
            <option value="warmup">Warm-up</option>
            <option value="dropset">Drop Set</option>
            <option value="failure">To Failure</option>
          </select>
        </div>
        <button
          onClick={() => dispatch({ type: 'REMOVE_SET', exerciseId: liveExerciseId, setId: set.id })}
          className="rounded-md p-1 text-zinc-700 transition-colors hover:text-red-400"
          aria-label="Remove set"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Inputs row */}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="mb-1 block text-[10px] text-zinc-600">Weight (kg)</label>
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            value={set.weightKg}
            onChange={e => updateField('weightKg', e.target.value)}
            placeholder="0"
            className={baseInput}
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] text-zinc-600">Reps</label>
          <input
            type="number"
            inputMode="numeric"
            min="0"
            value={set.reps}
            onChange={e => updateField('reps', e.target.value)}
            placeholder="0"
            className={baseInput}
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] text-zinc-600">RPE</label>
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="1"
            max="10"
            value={set.rpe}
            onChange={e => updateField('rpe', e.target.value)}
            placeholder="—"
            className={baseInput}
          />
        </div>
      </div>

      {/* Last session reference */}
      <div className="mt-1.5 pl-0.5">
        <LastSessionLabel exerciseId={exerciseId} setIndex={setIndex} />
      </div>

      {/* Complete / Undo button */}
      {set.completed ? (
        <button
          onClick={() => dispatch({ type: 'UPDATE_SET', exerciseId: liveExerciseId, setId: set.id, patch: { completed: false } })}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-800/50 bg-emerald-950/20 py-2.5 text-sm font-medium text-emerald-400 transition-colors hover:bg-zinc-800 hover:text-zinc-300 hover:border-zinc-700"
        >
          <CheckCircle2 className="h-4 w-4" /> Completed — tap to undo
        </button>
      ) : (
        <button
          onClick={handleComplete}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-800 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-emerald-900/40 hover:text-emerald-400"
        >
          <Check className="h-4 w-4" /> Mark Complete
        </button>
      )}
    </div>
  )
}

// =============================================================================
// Exercise Block
// =============================================================================

function ExerciseBlock({ exercise }: { exercise: LiveExercise }) {
  const { dispatch } = useWorkout()

  return (
    <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/20">
          <Dumbbell className="h-4 w-4 text-indigo-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-100">{exercise.name}</p>
          {exercise.restSeconds && (
            <p className="text-[10px] text-zinc-600">{exercise.restSeconds}s rest</p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => dispatch({ type: 'TOGGLE_COLLAPSE', id: exercise.id })}
            className="rounded-lg p-1.5 text-zinc-500 hover:text-zinc-300"
            aria-label={exercise.collapsed ? 'Expand' : 'Collapse'}
          >
            {exercise.collapsed
              ? <ChevronDown className="h-4 w-4" />
              : <ChevronUp   className="h-4 w-4" />}
          </button>
          <button
            onClick={() => dispatch({ type: 'REMOVE_EXERCISE', id: exercise.id })}
            className="rounded-lg p-1.5 text-zinc-700 hover:text-red-400"
            aria-label="Remove exercise"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Sets */}
      {!exercise.collapsed && (
        <div className="space-y-2 px-3 pb-3">
          {exercise.sets.map((set, i) => (
            <SetRow
              key={set.id}
              exerciseId={exercise.exerciseId}
              liveExerciseId={exercise.id}
              set={set}
              setIndex={i}
              restSeconds={exercise.restSeconds}
            />
          ))}
          <button
            onClick={() => dispatch({ type: 'ADD_SET', exerciseId: exercise.id })}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-zinc-700 py-2.5 text-sm text-zinc-500 transition-colors hover:border-indigo-600/60 hover:text-indigo-400"
          >
            <Plus className="h-4 w-4" /> Add Set
          </button>
        </div>
      )}
    </div>
  )
}

// =============================================================================
// Discard Confirm Modal
// =============================================================================

function DiscardModal({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void
  onCancel:  () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-sm rounded-t-3xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl sm:rounded-2xl">
        <h2 className="mb-1 text-lg font-bold text-zinc-100">Discard Workout?</h2>
        <p className="mb-6 text-sm text-zinc-500">
          All logged sets will be lost. This cannot be undone.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 rounded-xl border border-zinc-700 py-3 text-sm font-medium text-zinc-400 hover:bg-zinc-800"
          >
            Keep Going
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-red-700 py-3 text-sm font-semibold text-white hover:bg-red-600"
          >
            Discard
          </button>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// Session Name Modal
// =============================================================================

function SessionNameModal({ onStart }: { onStart: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-sm rounded-t-3xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl sm:rounded-2xl">
        <h2 className="mb-1 text-lg font-bold text-zinc-100">Name your workout</h2>
        <p className="mb-5 text-sm text-zinc-500">Give this session a descriptive name.</p>
        <input
          autoFocus
          type="text"
          placeholder="e.g. Upper Body A"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && name.trim() && onStart(name.trim())}
          className="mb-4 block w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-indigo-500"
          maxLength={100}
        />
        <button
          onClick={() => name.trim() && onStart(name.trim())}
          disabled={!name.trim()}
          className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-40"
        >
          Start Workout
        </button>
      </div>
    </div>
  )
}

// =============================================================================
// Finish Modal
// =============================================================================

function FinishModal({
  onSave,
  onCancel,
  saving,
}: {
  onSave:   (rating: number | null, notes: string) => void
  onCancel: () => void
  saving:   boolean
}) {
  const [rating, setRating] = useState<number | null>(null)
  const [notes,  setNotes]  = useState('')

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-sm rounded-t-3xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl sm:rounded-2xl">
        <h2 className="mb-1 text-lg font-bold text-zinc-100">Finish Workout</h2>
        <p className="mb-5 text-sm text-zinc-500">Great work! Rate your session before saving.</p>

        {/* Star rating */}
        <div className="mb-4">
          <p className="mb-2 text-xs font-medium text-zinc-500">Session Rating</p>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map(star => (
              <button
                key={star}
                onClick={() => setRating(star === rating ? null : star)}
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl border text-lg transition-colors',
                  rating !== null && star <= rating
                    ? 'border-amber-500/60 bg-amber-950/40 text-amber-400'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-600 hover:border-zinc-700 hover:text-zinc-400',
                )}
              >
                ★
              </button>
            ))}
          </div>
        </div>

        <textarea
          placeholder="Session notes (optional)…"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={3}
          className="mb-5 block w-full resize-none rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-indigo-500"
        />

        <div className="flex gap-2">
          <button
            onClick={onCancel}
            disabled={saving}
            className="flex-1 rounded-xl border border-zinc-700 py-3 text-sm font-medium text-zinc-400 hover:bg-zinc-800"
          >
            Back
          </button>
          <button
            onClick={() => onSave(rating, notes)}
            disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving
              ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
              : <><Check className="h-4 w-4" /> Save Workout</>}
          </button>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// Exercise Picker (inline quick-add from a search + recent list)
// Accepts a list of available exercises fetched by the parent server component
// and passed as a prop.
// =============================================================================

interface AvailableExercise {
  id:   string
  name: string
  rest_seconds?: number | null
}

function ExercisePicker({
  exercises,
  onAdd,
  onClose,
}: {
  exercises: AvailableExercise[]
  onAdd:     (ex: AvailableExercise) => void
  onClose:   () => void
}) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(
    () => exercises.filter(e => e.name.toLowerCase().includes(query.toLowerCase())),
    [exercises, query],
  )

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center">
      <div className="flex h-[75vh] w-full max-w-sm flex-col rounded-t-3xl border border-zinc-800 bg-zinc-950 shadow-2xl sm:h-[60vh] sm:rounded-2xl">
        <div className="flex items-center gap-3 border-b border-zinc-800 px-4 py-4">
          <input
            autoFocus
            type="text"
            placeholder="Search exercises…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-600 outline-none"
          />
          <button onClick={onClose} className="rounded-lg p-1 text-zinc-500 hover:text-zinc-300">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <Dumbbell className="mb-3 h-8 w-8 text-zinc-800" />
              <p className="text-sm text-zinc-600">No exercises found</p>
            </div>
          ) : (
            filtered.map(ex => (
              <button
                key={ex.id}
                onClick={() => { onAdd(ex); onClose() }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-900"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800">
                  <Dumbbell className="h-4 w-4 text-zinc-500" />
                </div>
                <span className="text-sm text-zinc-200">{ex.name}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// Main Logger Component (receives exercises from server component)
// =============================================================================

export function WorkoutLoggerClient({
  availableExercises,
  assignedProgramId,
  programDayId,
  templateName,
  initialExercises = [],
}: {
  availableExercises: AvailableExercise[]
  assignedProgramId?: string | null
  programDayId?:      string | null
  templateName?:      string | null
  initialExercises?:  InitialExercise[]
}) {
  const router      = useRouter()
  const queryClient = useQueryClient()

  // Lazily initialise the reducer so template exercises are pre-loaded and
  // the session starts in 'active' phase immediately when templateName is
  // provided — avoids the idle-guard flash and the empty exercise list.
  const [state, dispatch] = useReducer(reducer, { templateName, initialExercises }, (args) => {
    const exercises: LiveExercise[] = (args.initialExercises ?? []).map((ex, i) => ({
      id:          uid(),
      exerciseId:  ex.exerciseId,
      name:        ex.name,
      position:    i + 1,
      sets:        Array.from({ length: Math.max(1, ex.sets) }, (_, j) => ({
        ...makeSet(j + 1),
        reps: ex.reps ?? '',
      })),
      restSeconds: ex.restSeconds,
      collapsed:   false,
    }))
    if (args.templateName) {
      return {
        ...initial,
        phase:     'active' as const,
        name:      args.templateName,
        startedAt: new Date().toISOString(),
        exercises,
      }
    }
    return { ...initial, exercises }
  })

  const [showNameModal,    setShowNameModal]    = useState(!templateName)
  const [showFinishModal,  setShowFinishModal]  = useState(false)
  const [showExercisePick, setShowExercisePick] = useState(false)
  const [showDiscardModal, setShowDiscardModal] = useState(false)
  const [saveError,        setSaveError]        = useState<string | null>(null)
  const [savedData, setSavedData] = useState<{ prCount: number; durationSeconds: number } | null>(null)
  const elapsedRef = useRef<number>(0)
  const timerRef   = useRef<ReturnType<typeof setInterval> | null>(null)
  const [elapsed, setElapsed] = useState(0)

  // Session timer
  useEffect(() => {
    if (state.phase !== 'active') return
    timerRef.current = setInterval(() => {
      elapsedRef.current += 1
      setElapsed(elapsedRef.current)
    }, 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [state.phase])

  function handleStart(name: string) {
    dispatch({ type: 'START', payload: { name } })
    setShowNameModal(false)
  }

  function handleDiscard() {
    if (timerRef.current) clearInterval(timerRef.current)
    router.replace('/client/workouts/tracker')
  }

  function handleAddExercise(ex: AvailableExercise) {
    const block: LiveExercise = {
      id:          uid(),
      exerciseId:  ex.id,
      name:        ex.name,
      position:    state.exercises.length + 1,
      sets:        [makeSet(1)],
      restSeconds: ex.rest_seconds ?? 90,
      collapsed:   false,
    }
    dispatch({ type: 'ADD_EXERCISE', payload: block })
  }

  async function handleSave(rating: number | null, notes: string) {
    if (!state.startedAt) return
    dispatch({ type: 'SET_PHASE', phase: 'saving' })
    setSaveError(null)

    const completedAt = new Date().toISOString()

    const payload: SaveWorkoutSessionPayload = {
      name:                state.name,
      started_at:          state.startedAt,
      completed_at:        completedAt,
      program_day_id:      programDayId      ?? null,
      assigned_program_id: assignedProgramId ?? null,
      rating:              rating,
      notes:               notes || null,
      exercise_blocks: state.exercises
        .filter(e => e.sets.some(s => s.completed || (s.weightKg && s.reps)))
        .map((e, ei) => ({
          exercise_id: e.exerciseId,
          position:    ei + 1,
          sets: e.sets
            .filter(s => s.completed || (s.weightKg && s.reps))
            .map((s, si) => ({
              set_number: si + 1,
              set_type:   s.setType,
              weight_kg:  s.weightKg ? parseFloat(s.weightKg) : null,
              reps:       s.reps     ? parseInt(s.reps, 10)   : null,
              rpe:        s.rpe      ? parseFloat(s.rpe)      : null,
              notes:      s.notes    || null,
            })),
        })),
    }

    try {
      const { saveWorkoutSession } = await import('@/actions/workout.actions')
      const result = await saveWorkoutSession(payload)

      if (result.error) {
        setSaveError(result.error)
        dispatch({ type: 'SET_PHASE', phase: 'active' })
        setShowFinishModal(true)
        return
      }

      // Invalidate caches
      queryClient.invalidateQueries({ queryKey: ['personal-records'] })
      queryClient.invalidateQueries({ queryKey: ['recent-workout-sessions'] })

      setSavedData({
        prCount:         result.data?.new_pr_count ?? 0,
        durationSeconds: elapsedRef.current,
      })
      dispatch({ type: 'SET_PHASE', phase: 'done' })
    } catch {
      setSaveError('Network error — please try again.')
      dispatch({ type: 'SET_PHASE', phase: 'active' })
      setShowFinishModal(true)
    }
  }

  const elapsedMins = Math.floor(elapsed / 60)
  const elapsedSecs = elapsed % 60

  // ── Done screen ───────────────────────────────────────────────────────────
  if (state.phase === 'done' && savedData) {
    const mins = Math.floor(savedData.durationSeconds / 60)
    const secs = savedData.durationSeconds % 60
    const totalSets = state.exercises.reduce((acc, ex) => acc + ex.sets.filter(s => s.completed).length, 0)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-zinc-950 px-6 py-12">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600/20 ring-4 ring-emerald-600/30">
          <CheckCircle2 className="h-10 w-10 text-emerald-400" />
        </div>
        <div className="text-center">
          <h1 className="text-2xl font-bold text-zinc-100">Workout Complete!</h1>
          <p className="mt-1 text-sm text-zinc-500">{state.name}</p>
        </div>
        {/* Stats */}
        <div className="grid w-full max-w-xs grid-cols-3 gap-3">
          <div className="flex flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-4">
            <Clock className="mb-1 h-5 w-5 text-indigo-400" />
            <span className="tabular-nums text-lg font-bold text-zinc-100">
              {mins}:{String(secs).padStart(2, '0')}
            </span>
            <span className="text-[10px] text-zinc-600">Duration</span>
          </div>
          <div className="flex flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-4">
            <Dumbbell className="mb-1 h-5 w-5 text-indigo-400" />
            <span className="text-lg font-bold text-zinc-100">{totalSets}</span>
            <span className="text-[10px] text-zinc-600">Sets done</span>
          </div>
          <div className="flex flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-4">
            <Trophy className="mb-1 h-5 w-5 text-amber-400" />
            <span className="text-lg font-bold text-zinc-100">{savedData.prCount}</span>
            <span className="text-[10px] text-zinc-600">{savedData.prCount === 1 ? 'New PR' : 'New PRs'}</span>
          </div>
        </div>
        {savedData.prCount > 0 && (
          <p className="text-center text-sm font-medium text-amber-400">
            🏆 {savedData.prCount} new personal record{savedData.prCount > 1 ? 's' : ''}!
          </p>
        )}
        {/* Actions */}
        <div className="flex w-full max-w-xs flex-col gap-3">
          <button
            onClick={() => router.push('/client/dashboard')}
            className="w-full rounded-2xl bg-emerald-600 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
          >
            Back to Dashboard
          </button>
          <button
            onClick={() => router.push('/client/workouts/tracker')}
            className="w-full rounded-2xl border border-zinc-700 py-3.5 text-sm font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
          >
            Retry Workout
          </button>
        </div>
      </div>
    )
  }

  // ── Idle guard (should not normally render) ──────────────────────────────
  if (state.phase === 'idle' && !showNameModal) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-950 px-4">
        <Dumbbell className="h-10 w-10 text-zinc-700" />
        <p className="text-sm text-zinc-500">Session ended.</p>
      </div>
    )
  }

  return (
    <WorkoutContext.Provider value={{ state, dispatch }}>

      {showNameModal && <SessionNameModal onStart={handleStart} />}

      {showDiscardModal && (
        <DiscardModal
          onConfirm={handleDiscard}
          onCancel={() => setShowDiscardModal(false)}
        />
      )}

      {showFinishModal && (
        <FinishModal
          onSave={handleSave}
          onCancel={() => setShowFinishModal(false)}
          saving={state.phase === 'saving'}
        />
      )}

      {showExercisePick && (
        <ExercisePicker
          exercises={availableExercises}
          onAdd={handleAddExercise}
          onClose={() => setShowExercisePick(false)}
        />
      )}

      {/* ── Header bar ──────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-zinc-800/80 bg-zinc-950/90 px-4 py-3 backdrop-blur-sm">
        <Dumbbell className="h-5 w-5 shrink-0 text-indigo-400" />
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-100">{state.name}</p>
          <div className="flex items-center gap-1 text-xs text-zinc-500">
            <Clock className="h-3 w-3" />
            <span className="tabular-nums">
              {elapsedMins}:{String(elapsedSecs).padStart(2, '0')}
            </span>
            <span>·</span>
            <span>{state.exercises.length} exercises</span>
          </div>
        </div>
        <button
          onClick={() => setShowDiscardModal(true)}
          className="flex items-center gap-1.5 rounded-xl border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-400 hover:border-red-800 hover:text-red-400"
        >
          <X className="h-3.5 w-3.5" /> Discard
        </button>
        <button
          onClick={() => setShowFinishModal(true)}
          className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
        >
          <Square className="h-3.5 w-3.5" /> Finish
        </button>
      </header>

      {/* ── Body ────────────────────────────────────────────────────────── */}
      <div className="mx-auto max-w-lg px-3 pb-40 pt-4 space-y-3">

        {saveError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-800/50 bg-red-950/30 px-4 py-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <p className="text-sm text-red-300">{saveError}</p>
          </div>
        )}

        {state.exercises.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Dumbbell className="mb-4 h-12 w-12 text-zinc-800" />
            <p className="text-base font-medium text-zinc-500">No exercises yet</p>
            <p className="mt-1 text-sm text-zinc-700">Tap below to add your first exercise</p>
          </div>
        ) : (
          state.exercises.map(ex => (
            <ExerciseBlock key={ex.id} exercise={ex} />
          ))
        )}

        {/* Add exercise button */}
        <button
          onClick={() => setShowExercisePick(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-700 py-4 text-sm font-medium text-zinc-500 transition-colors hover:border-indigo-600/50 hover:text-indigo-400"
        >
          <Plus className="h-5 w-5" /> Add Exercise
        </button>

      </div>

      {/* Rest timer */}
      <RestTimerBar />

    </WorkoutContext.Provider>
  )
}
