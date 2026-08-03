'use client'

// =============================================================================
// Workout Session Context & State Machine
//
// Manages the full lifecycle of an active workout session entirely in memory,
// persisting to localStorage on every state change so the session survives
// accidental navigation or a browser refresh.
//
// Hierarchy:
//   LiveSessionState
//     └─ LiveExerciseBlock[]
//           └─ LiveSet[]
//
// Weight and reps are kept as strings so form <input> elements remain
// controlled without conversion friction.  They are parsed to numbers only
// when the session is serialised for the server action.
// =============================================================================

import {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ReactNode,
  type Dispatch,
} from 'react'

import type { SetType } from '@/types/database.types'
import type { TemplateWithExercises } from '@/types'

// ---------------------------------------------------------------------------
// Unique ID helper (no external dep — uses Web Crypto)
// ---------------------------------------------------------------------------
function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 12)
}

// =============================================================================
// State shapes
// =============================================================================

export interface LiveSet {
  tempId:       string
  set_number:   number
  set_type:     SetType
  weight_kg:    string          // raw input string
  reps:         string          // raw input string
  rpe:          string          // raw input string
  notes:        string
  is_completed: boolean
  completed_at: number | null   // Date.now() timestamp
  is_pr:        boolean         // set by client-side PR detection
}

export interface LiveExerciseBlock {
  tempId:        string
  exercise_id:   string
  exercise_name: string
  muscle_groups: string[]
  equipment:     string | null
  position:      number
  rest_seconds:  number         // default rest after a completed set
  sets:          LiveSet[]
}

export interface RestTimerState {
  total_seconds:     number
  remaining_seconds: number
  exercise_temp_id:  string
  started_at:        number     // Date.now()
}

export type SessionStatus = 'idle' | 'active' | 'finishing'

export interface LiveSessionState {
  status:              SessionStatus
  session_id:          string | null
  name:                string
  started_at:          number | null  // Date.now()
  assigned_program_id: string | null
  program_day_id:      string | null
  exercise_blocks:     LiveExerciseBlock[]
  rest_timer:          RestTimerState | null
}

// =============================================================================
// Actions
// =============================================================================

export type SessionAction =
  | {
      type: 'INIT_EMPTY'
      payload: {
        name:                string
        assigned_program_id?: string | null
        program_day_id?:      string | null
      }
    }
  | {
      type: 'INIT_FROM_TEMPLATE'
      payload: {
        name:                 string
        assigned_program_id?: string | null
        program_day_id?:      string | null
        template:             TemplateWithExercises
      }
    }
  | { type: 'SET_SESSION_ID'; payload: string }
  | {
      type: 'ADD_EXERCISE'
      payload: {
        id:            string
        name:          string
        muscle_groups: string[]
        equipment:     string | null
      }
    }
  | { type: 'REMOVE_EXERCISE'; payload: { tempId: string } }
  | { type: 'MOVE_EXERCISE_UP';   payload: { tempId: string } }
  | { type: 'MOVE_EXERCISE_DOWN'; payload: { tempId: string } }
  | { type: 'ADD_SET';    payload: { exerciseTempId: string } }
  | { type: 'REMOVE_SET'; payload: { exerciseTempId: string; setTempId: string } }
  | {
      type: 'UPDATE_SET'
      payload: {
        exerciseTempId: string
        setTempId:      string
        field:          'weight_kg' | 'reps' | 'rpe' | 'notes' | 'set_type'
        value:          string
      }
    }
  | {
      type: 'COMPLETE_SET'
      payload: {
        exerciseTempId: string
        setTempId:      string
        weight_kg:      string
        reps:           string
        rpe:            string
      }
    }
  | { type: 'UNCOMPLETE_SET'; payload: { exerciseTempId: string; setTempId: string } }
  | { type: 'MARK_SET_PR';    payload: { exerciseTempId: string; setTempId: string } }
  | {
      type: 'START_REST_TIMER'
      payload: { duration_seconds: number; exercise_temp_id: string }
    }
  | { type: 'TICK_REST_TIMER';  payload: { remaining_seconds: number } }
  | { type: 'EXTEND_REST_TIMER'; payload: { extra_seconds: number } }
  | { type: 'STOP_REST_TIMER' }
  | { type: 'MARK_FINISHING' }
  | { type: 'DISCARD' }

// =============================================================================
// Constants
// =============================================================================

const INITIAL_STATE: LiveSessionState = {
  status:              'idle',
  session_id:          null,
  name:                '',
  started_at:          null,
  assigned_program_id: null,
  program_day_id:      null,
  exercise_blocks:     [],
  rest_timer:          null,
}

const STORAGE_KEY = 'coaching_hub_live_session'

// =============================================================================
// Helpers
// =============================================================================

function makeEmptySet(setNumber: number, prefill?: Pick<LiveSet, 'weight_kg' | 'reps' | 'set_type'>): LiveSet {
  return {
    tempId:       generateId(),
    set_number:   setNumber,
    set_type:     prefill?.set_type ?? 'normal',
    weight_kg:    prefill?.weight_kg ?? '',
    reps:         prefill?.reps ?? '',
    rpe:          '',
    notes:        '',
    is_completed: false,
    completed_at: null,
    is_pr:        false,
  }
}

function reindexPositions<T extends { position: number }>(items: T[]): T[] {
  return items.map((item, idx) => ({ ...item, position: idx + 1 }))
}

// =============================================================================
// Reducer
// =============================================================================

function reducer(state: LiveSessionState, action: SessionAction): LiveSessionState {
  switch (action.type) {

    case 'INIT_EMPTY': {
      return {
        ...INITIAL_STATE,
        status:              'active',
        name:                action.payload.name,
        started_at:          Date.now(),
        assigned_program_id: action.payload.assigned_program_id ?? null,
        program_day_id:      action.payload.program_day_id ?? null,
      }
    }

    case 'INIT_FROM_TEMPLATE': {
      const blocks: LiveExerciseBlock[] = action.payload.template
        .template_exercises
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((te, idx) => ({
          tempId:        generateId(),
          exercise_id:   te.exercise.id,
          exercise_name: te.exercise.name,
          muscle_groups: te.exercise.muscle_groups,
          equipment:     te.exercise.equipment,
          position:      idx + 1,
          rest_seconds:  te.rest_seconds ?? 90,
          sets:          Array.from({ length: te.sets }, (_, i) => makeEmptySet(i + 1)),
        }))

      return {
        ...INITIAL_STATE,
        status:              'active',
        name:                action.payload.name,
        started_at:          Date.now(),
        assigned_program_id: action.payload.assigned_program_id ?? null,
        program_day_id:      action.payload.program_day_id ?? null,
        exercise_blocks:     blocks,
      }
    }

    case 'SET_SESSION_ID':
      return { ...state, session_id: action.payload }

    case 'ADD_EXERCISE': {
      const block: LiveExerciseBlock = {
        tempId:        generateId(),
        exercise_id:   action.payload.id,
        exercise_name: action.payload.name,
        muscle_groups: action.payload.muscle_groups,
        equipment:     action.payload.equipment,
        position:      state.exercise_blocks.length + 1,
        rest_seconds:  90,
        sets:          [makeEmptySet(1)],
      }
      return { ...state, exercise_blocks: [...state.exercise_blocks, block] }
    }

    case 'REMOVE_EXERCISE': {
      const filtered = state.exercise_blocks.filter(b => b.tempId !== action.payload.tempId)
      return { ...state, exercise_blocks: reindexPositions(filtered) }
    }

    case 'MOVE_EXERCISE_UP':
    case 'MOVE_EXERCISE_DOWN': {
      const blocks  = [...state.exercise_blocks]
      const idx     = blocks.findIndex(b => b.tempId === action.payload.tempId)
      if (idx === -1) return state
      const delta   = action.type === 'MOVE_EXERCISE_UP' ? -1 : 1
      const newIdx  = idx + delta
      if (newIdx < 0 || newIdx >= blocks.length) return state
      ;[blocks[idx], blocks[newIdx]] = [blocks[newIdx], blocks[idx]]
      return { ...state, exercise_blocks: reindexPositions(blocks) }
    }

    case 'ADD_SET': {
      return {
        ...state,
        exercise_blocks: state.exercise_blocks.map(block => {
          if (block.tempId !== action.payload.exerciseTempId) return block
          const last    = block.sets[block.sets.length - 1]
          const newSet  = makeEmptySet(block.sets.length + 1, last
            ? { weight_kg: last.weight_kg, reps: last.reps, set_type: last.set_type }
            : undefined,
          )
          return { ...block, sets: [...block.sets, newSet] }
        }),
      }
    }

    case 'REMOVE_SET': {
      return {
        ...state,
        exercise_blocks: state.exercise_blocks.map(block => {
          if (block.tempId !== action.payload.exerciseTempId) return block
          const sets = block.sets
            .filter(s => s.tempId !== action.payload.setTempId)
            .map((s, i) => ({ ...s, set_number: i + 1 }))
          return { ...block, sets }
        }),
      }
    }

    case 'UPDATE_SET': {
      return {
        ...state,
        exercise_blocks: state.exercise_blocks.map(block => {
          if (block.tempId !== action.payload.exerciseTempId) return block
          return {
            ...block,
            sets: block.sets.map(set =>
              set.tempId !== action.payload.setTempId
                ? set
                : { ...set, [action.payload.field]: action.payload.value },
            ),
          }
        }),
      }
    }

    case 'COMPLETE_SET': {
      return {
        ...state,
        exercise_blocks: state.exercise_blocks.map(block => {
          if (block.tempId !== action.payload.exerciseTempId) return block
          return {
            ...block,
            sets: block.sets.map(set =>
              set.tempId !== action.payload.setTempId
                ? set
                : {
                    ...set,
                    weight_kg:    action.payload.weight_kg,
                    reps:         action.payload.reps,
                    rpe:          action.payload.rpe,
                    is_completed: true,
                    completed_at: Date.now(),
                  },
            ),
          }
        }),
      }
    }

    case 'UNCOMPLETE_SET': {
      return {
        ...state,
        exercise_blocks: state.exercise_blocks.map(block => {
          if (block.tempId !== action.payload.exerciseTempId) return block
          return {
            ...block,
            sets: block.sets.map(set =>
              set.tempId !== action.payload.setTempId
                ? set
                : { ...set, is_completed: false, completed_at: null, is_pr: false },
            ),
          }
        }),
      }
    }

    case 'MARK_SET_PR': {
      return {
        ...state,
        exercise_blocks: state.exercise_blocks.map(block => {
          if (block.tempId !== action.payload.exerciseTempId) return block
          return {
            ...block,
            sets: block.sets.map(set =>
              set.tempId !== action.payload.setTempId ? set : { ...set, is_pr: true },
            ),
          }
        }),
      }
    }

    case 'START_REST_TIMER': {
      return {
        ...state,
        rest_timer: {
          total_seconds:     action.payload.duration_seconds,
          remaining_seconds: action.payload.duration_seconds,
          exercise_temp_id:  action.payload.exercise_temp_id,
          started_at:        Date.now(),
        },
      }
    }

    case 'TICK_REST_TIMER': {
      if (!state.rest_timer) return state
      if (action.payload.remaining_seconds <= 0) {
        return { ...state, rest_timer: null }
      }
      return {
        ...state,
        rest_timer: { ...state.rest_timer, remaining_seconds: action.payload.remaining_seconds },
      }
    }

    case 'EXTEND_REST_TIMER': {
      if (!state.rest_timer) return state
      return {
        ...state,
        rest_timer: {
          ...state.rest_timer,
          total_seconds:     state.rest_timer.total_seconds + action.payload.extra_seconds,
          remaining_seconds: state.rest_timer.remaining_seconds + action.payload.extra_seconds,
        },
      }
    }

    case 'STOP_REST_TIMER':
      return { ...state, rest_timer: null }

    case 'MARK_FINISHING':
      return { ...state, status: 'finishing' }

    case 'DISCARD':
      return INITIAL_STATE

    default:
      return state
  }
}

// =============================================================================
// Context
// =============================================================================

interface WorkoutSessionContextValue {
  state:               LiveSessionState
  dispatch:            Dispatch<SessionAction>
  // Derived values (memoised)
  totalVolumeKg:       number
  completedSetsCount:  number
  totalSetsCount:      number
  elapsedSeconds:      number
  // Convenience helpers
  isActive:            boolean
  hasExercises:        boolean
}

const WorkoutSessionContext = createContext<WorkoutSessionContextValue | null>(null)

// =============================================================================
// Provider
// =============================================================================

export function WorkoutSessionProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(
    reducer,
    INITIAL_STATE,
    (initial): LiveSessionState => {
      if (typeof window === 'undefined') return initial
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return initial
        const parsed = JSON.parse(raw) as LiveSessionState
        if (parsed.status === 'active' || parsed.status === 'finishing') {
          return parsed
        }
      } catch {
        // Corrupted storage — fall through to initial state
      }
      return initial
    },
  )

  // ── Persist on every state change ──────────────────────────────────────────
  useEffect(() => {
    if (state.status === 'idle') {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      } catch {
        // Quota exceeded — non-fatal
      }
    }
  }, [state])

  // ── Rest timer countdown ───────────────────────────────────────────────────
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current)
      timerIntervalRef.current = null
    }

    if (state.rest_timer) {
      const { started_at, total_seconds } = state.rest_timer
      timerIntervalRef.current = setInterval(() => {
        const elapsed    = Math.floor((Date.now() - started_at) / 1000)
        const remaining  = Math.max(0, total_seconds - elapsed)
        dispatch({ type: 'TICK_REST_TIMER', payload: { remaining_seconds: remaining } })
      }, 500)
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.rest_timer?.started_at, state.rest_timer?.total_seconds])

  // ── Session elapsed timer ──────────────────────────────────────────────────
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    state.started_at ? Math.floor((Date.now() - state.started_at) / 1000) : 0,
  )

  useEffect(() => {
    if (state.status !== 'active' || !state.started_at) return
    const iv = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - state.started_at!) / 1000))
    }, 1000)
    return () => clearInterval(iv)
  }, [state.status, state.started_at])

  // ── Derived values ─────────────────────────────────────────────────────────
  const { totalVolumeKg, completedSetsCount, totalSetsCount } = useMemo(() => {
    let volume    = 0
    let completed = 0
    let total     = 0

    for (const block of state.exercise_blocks) {
      total += block.sets.length
      for (const set of block.sets) {
        if (set.is_completed) {
          completed++
          const w = Number(set.weight_kg)
          const r = Number(set.reps)
          if (w > 0 && r > 0) volume += w * r
        }
      }
    }

    return {
      totalVolumeKg:      Math.round(volume * 10) / 10,
      completedSetsCount: completed,
      totalSetsCount:     total,
    }
  }, [state.exercise_blocks])

  const value = useMemo<WorkoutSessionContextValue>(() => ({
    state,
    dispatch,
    totalVolumeKg,
    completedSetsCount,
    totalSetsCount,
    elapsedSeconds,
    isActive:     state.status === 'active',
    hasExercises: state.exercise_blocks.length > 0,
  }), [state, totalVolumeKg, completedSetsCount, totalSetsCount, elapsedSeconds])

  return (
    <WorkoutSessionContext.Provider value={value}>
      {children}
    </WorkoutSessionContext.Provider>
  )
}

// =============================================================================
// Hook
// =============================================================================

export function useWorkoutSession(): WorkoutSessionContextValue {
  const ctx = useContext(WorkoutSessionContext)
  if (!ctx) {
    throw new Error('useWorkoutSession must be used inside <WorkoutSessionProvider>')
  }
  return ctx
}

// =============================================================================
// Selector hook — avoids re-renders when unrelated state changes
// =============================================================================

export function useExerciseBlock(tempId: string): LiveExerciseBlock | undefined {
  const { state } = useWorkoutSession()
  return state.exercise_blocks.find(b => b.tempId === tempId)
}

// =============================================================================
// Serialiser — converts LiveSessionState to the server-action payload shape
// =============================================================================

export function serialiseSession(
  state:       LiveSessionState,
  completedAt: Date,
  rating?:     number | null,
  notes?:      string | null,
) {
  return {
    name:                state.name,
    started_at:          new Date(state.started_at!).toISOString(),
    completed_at:        completedAt.toISOString(),
    program_day_id:      state.program_day_id      ?? null,
    assigned_program_id: state.assigned_program_id ?? null,
    rating:              rating ?? null,
    notes:               notes  ?? null,
    exercise_blocks: state.exercise_blocks
      .map(block => ({
        exercise_id: block.exercise_id,
        position:    block.position,
        sets: block.sets
          .filter(s => s.is_completed)
          .map(s => ({
            set_number:  s.set_number,
            set_type:    s.set_type,
            weight_kg:   s.weight_kg ? Number(s.weight_kg) : null,
            reps:        s.reps      ? Number(s.reps)      : null,
            rpe:         s.rpe       ? Number(s.rpe)       : null,
            notes:       s.notes || null,
          })),
      }))
      .filter(b => b.sets.length > 0),
  }
}
