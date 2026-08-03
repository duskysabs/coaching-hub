// =============================================================================
// Client-Side PR Detection Engine
// Runs synchronously in the browser immediately when a set is completed,
// giving instant visual feedback (gold flash, toast).
// The authoritative server-side check happens in the save-session action via
// the upsert_personal_record() PostgreSQL function.
// =============================================================================

import { estimated1RM } from '@/lib/fitness-formulas'
import type { PersonalRecord, RecordType } from '@/types/database.types'

// ---------------------------------------------------------------------------
// Result shape
// ---------------------------------------------------------------------------

export interface DetectedPR {
  record_type:    RecordType
  new_value:      number
  previous_value: number | null
  delta:          number | null  // new_value - previous_value
}

// ---------------------------------------------------------------------------
// Core detection function
// ---------------------------------------------------------------------------

/**
 * Compare a just-completed set against the caller's known PRs for the same
 * exercise.  Returns an array of record types that were beaten (can be empty,
 * or up to three entries: 'weight', 'reps', 'estimated_1rm').
 *
 * @param exerciseId   UUID of the exercise being logged
 * @param weightKg     Numeric weight from the completed set
 * @param reps         Numeric reps from the completed set
 * @param currentPRs   Full list of personal_records rows for this client
 *                     (RLS ensures they are already scoped to the right client)
 */
export function detectClientPRs(
  exerciseId:  string,
  weightKg:    number,
  reps:        number,
  currentPRs:  PersonalRecord[],
): DetectedPR[] {
  if (weightKg <= 0 || reps <= 0) return []

  const prsForExercise = currentPRs.filter(pr => pr.exercise_id === exerciseId)

  const getPR = (type: RecordType): PersonalRecord | undefined =>
    prsForExercise.find(pr => pr.record_type === type)

  const results: DetectedPR[] = []

  // — Weight PR —
  const weightPR = getPR('weight')
  if (!weightPR || weightKg > weightPR.value) {
    results.push({
      record_type:    'weight',
      new_value:      weightKg,
      previous_value: weightPR?.value ?? null,
      delta:          weightPR ? Math.round((weightKg - weightPR.value) * 10) / 10 : null,
    })
  }

  // — Reps PR — only tested when at or above the existing weight PR
  // (lifting fewer reps at much less weight should not count as a reps PR)
  const repsPR = getPR('reps')
  const topWeightForReps = weightPR?.value ?? 0
  if (weightKg >= topWeightForReps && (!repsPR || reps > repsPR.value)) {
    results.push({
      record_type:    'reps',
      new_value:      reps,
      previous_value: repsPR?.value ?? null,
      delta:          repsPR ? reps - repsPR.value : null,
    })
  }

  // — Estimated 1RM PR —
  const e1rm       = estimated1RM(weightKg, reps)
  const e1rmPR     = getPR('estimated_1rm')
  if (e1rm > 0 && (!e1rmPR || e1rm > e1rmPR.value)) {
    results.push({
      record_type:    'estimated_1rm',
      new_value:      e1rm,
      previous_value: e1rmPR?.value ?? null,
      delta:          e1rmPR ? Math.round((e1rm - e1rmPR.value) * 10) / 10 : null,
    })
  }

  return results
}

// ---------------------------------------------------------------------------
// Human-readable label helpers
// ---------------------------------------------------------------------------

export function prRecordTypeLabel(type: RecordType): string {
  switch (type) {
    case 'weight':        return 'Weight PR'
    case 'reps':          return 'Reps PR'
    case 'volume':        return 'Volume PR'
    case 'estimated_1rm': return 'Est. 1RM PR'
  }
}

export function prDeltaLabel(pr: DetectedPR): string {
  if (pr.delta === null) return 'First time!'
  switch (pr.record_type) {
    case 'weight':        return `+${pr.delta} kg`
    case 'reps':          return `+${pr.delta} rep${pr.delta !== 1 ? 's' : ''}`
    case 'volume':        return `+${pr.delta} kg`
    case 'estimated_1rm': return `+${pr.delta} kg`
  }
}
