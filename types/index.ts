// =============================================================================
// COACHING HUB — Extended & Composite Types
// All base row types are re-exported from database.types.ts.
// Composite types here are used by server actions, hooks, and components.
// =============================================================================

export type {
  // Enums
  UserRole,
  ClientStatus,
  MovementPattern,
  AssignedProgramStatus,
  SetType,
  RecordType,
  CheckinStatus,
  CoachNoteAuditAction,
  NotificationType,
  PhotoSlot,
  // JSONB shapes
  ProgramSnapshot,
  ProgramSnapshotWeek,
  ProgramSnapshotDay,
  ProgramSnapshotExercise,
  NotificationMetadataMap,
  // Row aliases
  Profile,
  Client,
  DailyMetric,
  ProgressPhoto,
  Exercise,
  WorkoutTemplate,
  TemplateExercise,
  Program,
  ProgramWeek,
  ProgramDay,
  AssignedProgram,
  WorkoutSession,
  ExerciseLog,
  PersonalRecord,
  WeeklyCheckin,
  CoachNote,
  CoachNoteAudit,
  Notification,
  // Table helpers
  Tables,
  TablesInsert,
  TablesUpdate,
  // Core
  Database,
  Json,
} from './database.types'

import type {
  Profile,
  Client,
  DailyMetric,
  Exercise,
  WorkoutTemplate,
  TemplateExercise,
  Program,
  ProgramWeek,
  ProgramDay,
  AssignedProgram,
  WorkoutSession,
  ExerciseLog,
  PersonalRecord,
  WeeklyCheckin,
  CoachNote,
  Notification,
  ProgramSnapshot,
  NotificationType,
  NotificationMetadataMap,
  Json,
} from './database.types'

// =============================================================================
// COMPOSITE TYPES — server action return shapes & component props
// These model the relational joins that are performed in server actions.
// =============================================================================

// ---------------------------------------------------------------------------
// Auth / Session
// ---------------------------------------------------------------------------

/** The shape stored in the session after sign-in. */
export interface SessionUser {
  id:        string
  email:     string
  role:      'coach' | 'client'
  full_name: string | null
  avatar_url: string | null
}

// ---------------------------------------------------------------------------
// Coach — client roster
// ---------------------------------------------------------------------------

/** Client card on the coach dashboard — profile + compliance summary. */
export interface ClientSummary extends Client {
  profile: Pick<Profile, 'id' | 'email' | 'full_name' | 'avatar_url'>
}

/** Full client detail view including latest check-in and metrics snapshot. */
export interface ClientDetail extends Client {
  profile:        Profile
  latest_metrics: DailyMetric | null
  latest_checkin: WeeklyCheckin | null
  active_program: AssignedProgramSummary | null
}

// ---------------------------------------------------------------------------
// Programs & Templates
// ---------------------------------------------------------------------------

/** Template with all ordered exercises populated. */
export interface TemplateWithExercises extends WorkoutTemplate {
  template_exercises: (TemplateExercise & {
    exercise: Pick<Exercise, 'id' | 'name' | 'muscle_groups' | 'equipment' | 'movement_pattern' | 'thumbnail_url'>
  })[]
}

/** Program with full week/day/template tree — used in the builder. */
export interface ProgramWithStructure extends Program {
  program_weeks: (ProgramWeek & {
    program_days: (ProgramDay & {
      template: TemplateWithExercises | null
    })[]
  })[]
}

/** Light program card for listing pages. */
export interface ProgramSummary extends Pick<Program, 'id' | 'name' | 'description' | 'duration_weeks' | 'is_archived' | 'created_at'> {
  assigned_count: number
}

/** Assigned program card shown to client and coach. */
export interface AssignedProgramSummary extends AssignedProgram {
  program_snapshot: ProgramSnapshot  // narrowed from Json
  program:          Pick<Program, 'id' | 'name' | 'duration_weeks'>
}

// ---------------------------------------------------------------------------
// Workout Logging
// ---------------------------------------------------------------------------

/** A single logged exercise block (all sets for one exercise in a session). */
export interface ExerciseBlock {
  exercise:   Pick<Exercise, 'id' | 'name' | 'muscle_groups' | 'equipment'>
  position:   number
  sets:       ExerciseLog[]
}

/** Full session detail — used in the session review screen. */
export interface WorkoutSessionDetail extends WorkoutSession {
  exercise_blocks:  ExerciseBlock[]
  personal_records: PersonalRecord[]
}

/** Minimal session card for history list. */
export interface WorkoutSessionCard extends Pick<
  WorkoutSession,
  'id' | 'name' | 'started_at' | 'completed_at' | 'duration_seconds' | 'total_volume_kg' | 'rating'
> {
  exercise_count: number
  set_count:      number
}

// ---------------------------------------------------------------------------
// Progress & Analytics
// ---------------------------------------------------------------------------

/** Single data point for Recharts line/bar charts. */
export interface MetricDataPoint {
  date:  string   // ISO date YYYY-MM-DD
  value: number | null
}

/** Aggregated weekly summary displayed on coach and client dashboards. */
export interface WeeklySummary {
  week_start_date:          string
  avg_weight_kg:            number | null
  avg_calories:             number | null
  avg_steps:                number | null
  avg_sleep_hours:          number | null
  total_workouts_completed: number
  compliance_score:         number | null
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

/**
 * Typed notification — narrows metadata to the correct shape per type.
 * Usage: const n = notification as TypedNotification<'new_pr'>
 */
export interface TypedNotification<T extends NotificationType> extends Omit<Notification, 'metadata'> {
  type:     T
  metadata: NotificationMetadataMap[T]
}

// ---------------------------------------------------------------------------
// Check-ins
// ---------------------------------------------------------------------------

/** Check-in list item for the coach review queue. */
export interface CheckinQueueItem extends Pick<
  WeeklyCheckin,
  | 'id'
  | 'client_id'
  | 'week_start_date'
  | 'status'
  | 'energy_level'
  | 'stress_level'
  | 'adherence_nutrition'
  | 'adherence_training'
  | 'created_at'
> {
  client: Pick<Profile, 'id' | 'full_name' | 'avatar_url'>
}

// ---------------------------------------------------------------------------
// Coach Notes
// ---------------------------------------------------------------------------

/** Note card for the client detail sidebar. */
export interface CoachNoteCard extends CoachNote {
  is_deleted: boolean   // derived: deleted_at !== null
}

// =============================================================================
// SERVER ACTION RESULT WRAPPER
// Provides a consistent { data, error } shape across all server actions.
// =============================================================================

export type ActionResult<T> =
  | { data: T; error: null }
  | { data: null; error: string }

// =============================================================================
// FORM INPUT TYPES (aligned with Zod schemas in /schemas/)
// These are plain objects — no DB-generated fields — used as React Hook Form
// default values and Zod parse targets.
// =============================================================================

export interface CreateClientInput {
  email:     string
  full_name: string
  goal?:     string
}

export interface UpsertDailyMetricInput {
  date:              string
  weight_kg?:        number | null
  body_fat_pct?:     number | null
  calories_consumed?: number | null
  protein_g?:        number | null
  carbs_g?:          number | null
  fats_g?:           number | null
  steps?:            number | null
  sleep_hours?:      number | null
  sleep_quality?:    number | null
  water_ml?:         number | null
  mood?:             number | null
  notes?:            string | null
}

export interface CreateExerciseInput {
  name:             string
  description?:     string | null
  muscle_groups?:   string[]
  equipment?:       string | null
  movement_pattern?: import('./database.types').MovementPattern | null
  video_url?:       string | null
  is_public?:       boolean
}

export interface CreateTemplateInput {
  name:                        string
  description?:                string | null
  estimated_duration_minutes?: number | null
}

export interface CreateProgramInput {
  name:           string
  description?:   string | null
  duration_weeks: number
}

export interface AssignProgramInput {
  program_id:  string
  client_id:   string
  start_date:  string
  notes?:      string | null
}

export interface StartSessionInput {
  name:                 string
  assigned_program_id?: string | null
  program_day_id?:      string | null
}

export interface LogSetInput {
  exercise_id:       string
  position:          number
  set_number:        number
  set_type?:         import('./database.types').SetType
  weight_kg?:        number | null
  reps?:             number | null
  duration_seconds?: number | null
  distance_m?:       number | null
  rpe?:              number | null
  notes?:            string | null
}

export interface SubmitCheckinInput {
  week_start_date:      string
  energy_level?:        number | null
  stress_level?:        number | null
  sleep_quality?:       number | null
  adherence_nutrition?: number | null
  adherence_training?:  number | null
  wins?:                string | null
  struggles?:           string | null
  questions?:           string | null
}

export interface RespondCheckinInput {
  checkin_id:     string
  coach_response: string
}

export interface CreateCoachNoteInput {
  client_id: string
  content:   string
  is_pinned?: boolean
}
