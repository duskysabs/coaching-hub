// =============================================================================
// Fitness Calculation Formulas
// All functions are pure and unit-testable.
// =============================================================================

/**
 * Epley 1RM estimate: weight × (1 + reps / 30)
 * Most accurate for moderate rep ranges (5–15).
 */
export function epley1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0
  if (reps === 1) return weightKg
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10
}

/**
 * Brzycki 1RM estimate: weight × 36 / (37 − reps)
 * More accurate for lower rep ranges (1–10).
 */
export function brzycki1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0 || reps >= 37) return 0
  if (reps === 1) return weightKg
  return Math.round((weightKg * 36) / (37 - reps) * 10) / 10
}

/**
 * Averaged Epley + Brzycki — used throughout the app as the canonical
 * estimated 1RM figure, rounded to 1 decimal place.
 */
export function estimated1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0
  if (reps === 1) return weightKg
  const e = epley1RM(weightKg, reps)
  const b = brzycki1RM(weightKg, reps)
  if (!b) return e           // brzycki undefined for reps >= 37
  return Math.round(((e + b) / 2) * 10) / 10
}

/**
 * Volume for a single set: weight (kg) × reps.
 * Returns 0 when either value is absent.
 */
export function setVolume(weightKg: number | null, reps: number | null): number {
  if (!weightKg || !reps) return 0
  return Math.round(weightKg * reps * 10) / 10
}

/**
 * Format an elapsed/countdown duration as MM:SS or H:MM:SS.
 */
export function formatDuration(totalSeconds: number): string {
  const abs = Math.abs(Math.floor(totalSeconds))
  const h = Math.floor(abs / 3600)
  const m = Math.floor((abs % 3600) / 60)
  const s = abs % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/**
 * Render a weight value cleanly — strips the `.0` suffix when the value is
 * a whole number.  Returns '—' for null / undefined.
 */
export function formatWeight(kg: number | null | undefined): string {
  if (kg === null || kg === undefined) return '—'
  return kg % 1 === 0 ? String(kg) : kg.toFixed(1)
}

/**
 * Render a rep count.  Returns '—' for null / undefined.
 */
export function formatReps(reps: number | null | undefined): string {
  if (reps === null || reps === undefined) return '—'
  return String(reps)
}
