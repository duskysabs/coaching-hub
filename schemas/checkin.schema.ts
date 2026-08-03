// Re-export from the canonical metrics schema file so imports from
// '@/schemas/checkin.schema' resolve cleanly.
export {
  submitCheckinSchema,
  coachCheckinResponseSchema,
} from './metrics.schema'

export type {
  SubmitCheckinFormValues,
  CoachCheckinResponseFormValues,
} from './metrics.schema'
