import { z } from 'zod'

// ---------------------------------------------------------------------------
// Start session (used in the name-prompt modal before logging begins)
// ---------------------------------------------------------------------------

export const startSessionSchema = z.object({
  name: z
    .string()
    .min(1, 'Session name is required')
    .max(100, 'Max 100 characters'),
  assigned_program_id: z.string().uuid().nullable().optional(),
  program_day_id:      z.string().uuid().nullable().optional(),
})

export type StartSessionFormValues = z.infer<typeof startSessionSchema>

// ---------------------------------------------------------------------------
// Individual set row — values are kept as strings in the live state so the
// inputs remain controlled.  Validation fires on completion/submit.
// ---------------------------------------------------------------------------

export const setInputSchema = z.object({
  weight_kg: z
    .string()
    .refine(
      v => v === '' || (Number(v) >= 0 && Number(v) <= 1500),
      { message: 'Weight must be 0 – 1500 kg' },
    ),
  reps: z
    .string()
    .refine(
      v => v === '' || (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 9999),
      { message: 'Reps must be a whole number 0 – 9999' },
    ),
  rpe: z
    .string()
    .refine(
      v => v === '' || (Number(v) >= 1 && Number(v) <= 10),
      { message: 'RPE must be 1 – 10' },
    )
    .optional(),
  set_type: z.enum(['normal', 'warmup', 'dropset', 'failure']).default('normal'),
  notes:    z.string().max(500).optional().nullable(),
})

export type SetInputFormValues = z.infer<typeof setInputSchema>

// ---------------------------------------------------------------------------
// Finish / save session
// ---------------------------------------------------------------------------

export const finishSessionSchema = z.object({
  rating: z.number().int().min(1).max(5).nullable().optional(),
  notes:  z.string().max(2000).nullable().optional(),
})

export type FinishSessionFormValues = z.infer<typeof finishSessionSchema>

// ---------------------------------------------------------------------------
// Server action payload — produced from LiveSessionState just before save
// ---------------------------------------------------------------------------

export const saveWorkoutSessionSchema = z.object({
  name:                z.string().min(1).max(100),
  started_at:          z.string().datetime(),
  completed_at:        z.string().datetime(),
  program_day_id:      z.string().uuid().nullable().optional(),
  assigned_program_id: z.string().uuid().nullable().optional(),
  rating:              z.number().int().min(1).max(5).nullable().optional(),
  notes:               z.string().max(2000).nullable().optional(),
  exercise_blocks: z.array(
    z.object({
      exercise_id: z.string().uuid(),
      position:    z.number().int().min(1),
      sets: z.array(
        z.object({
          set_number:       z.number().int().min(1),
          set_type:         z.enum(['normal', 'warmup', 'dropset', 'failure']),
          weight_kg:        z.number().min(0).max(1500).nullable(),
          reps:             z.number().int().min(0).max(9999).nullable(),
          rpe:              z.number().min(1).max(10).nullable().optional(),
          duration_seconds: z.number().int().min(0).nullable().optional(),
          notes:            z.string().max(500).nullable().optional(),
        }),
      ).min(1),
    }),
  ),
})

export type SaveWorkoutSessionPayload = z.infer<typeof saveWorkoutSessionSchema>
