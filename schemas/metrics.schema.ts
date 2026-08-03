import { z } from 'zod'

// ---------------------------------------------------------------------------
// Reusable helper — optional numeric string field with range guard.
// Transforms to number | null so server actions receive a typed value.
// ---------------------------------------------------------------------------
function optionalNumericString(min: number, max: number, label: string) {
  return z.preprocess(
    v => (v === '' || v == null ? null : Number(v)),
    z
      .number({ invalid_type_error: `${label} must be a number` })
      .min(min, `${label} must be between ${min} and ${max}`)
      .max(max, `${label} must be between ${min} and ${max}`)
      .nullable()
      .optional(),
  )
}

// ---------------------------------------------------------------------------
// Daily metric upsert — every field except `date` is optional so clients can
// log partial data (e.g., weight only) without invalidating the whole form.
// ---------------------------------------------------------------------------

export const upsertDailyMetricSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),

  weight_kg: z.preprocess(
    v => (v === '' || v == null ? null : Number(v)),
    z
      .number({ invalid_type_error: 'Weight must be a number' })
      .min(20, 'Weight must be between 20 and 500 kg')
      .max(500, 'Weight must be between 20 and 500 kg')
      .nullable()
      .optional(),
  ),

  calories_consumed: optionalNumericString(0, 15000, 'Calories'),
  protein_g:         optionalNumericString(0, 800, 'Protein'),
  carbs_g:           optionalNumericString(0, 2000, 'Carbohydrates'),
  fats_g:            optionalNumericString(0, 600, 'Fats'),
  steps:             optionalNumericString(0, 150000, 'Steps'),

  sleep_hours: z.preprocess(
    v => (v === '' || v == null ? null : Number(v)),
    z
      .number({ invalid_type_error: 'Sleep must be a number' })
      .min(0, 'Sleep must be 0–24 hours')
      .max(24, 'Sleep must be 0–24 hours')
      .nullable()
      .optional(),
  ),

  sleep_quality: z.number().int().min(1).max(10).nullable().optional(),
  mood:          z.number().int().min(1).max(10).nullable().optional(),

  notes: z.string().max(1000).nullable().optional(),
})

export type UpsertDailyMetricFormValues = z.infer<typeof upsertDailyMetricSchema>

// ---------------------------------------------------------------------------
// Weekly check-in (client side — subjective + open-ended fields only)
// avg_* fields are populated server-side from daily_metrics
// ---------------------------------------------------------------------------

export const submitCheckinSchema = z.object({
  week_start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),

  energy_level:        z.number().int().min(1).max(10).nullable().optional(),
  stress_level:        z.number().int().min(1).max(10).nullable().optional(),
  sleep_quality:       z.number().int().min(1).max(10).nullable().optional(),
  adherence_nutrition: z.number().int().min(1).max(10).nullable().optional(),
  adherence_training:  z.number().int().min(1).max(10).nullable().optional(),

  wins:      z.string().max(2000).nullable().optional(),
  struggles: z.string().max(2000).nullable().optional(),
  questions: z.string().max(2000).nullable().optional(),
})

export type SubmitCheckinFormValues = z.infer<typeof submitCheckinSchema>

// ---------------------------------------------------------------------------
// Coach check-in response
// ---------------------------------------------------------------------------

export const coachCheckinResponseSchema = z.object({
  checkin_id:     z.string().uuid(),
  coach_response: z.string().min(1, 'Response cannot be empty').max(5000),
})

export type CoachCheckinResponseFormValues = z.infer<typeof coachCheckinResponseSchema>
