// =============================================================================
// COACHING HUB — Supabase Database Types
// Auto-maintained to match supabase/migrations/20260606000000_initial_schema.sql
// Do NOT edit structural Row/Insert/Update types by hand; regenerate with:
//   npx supabase gen types typescript --project-id <ref> --schema public > types/database.types.ts
// Hand-authored additions below the Database export are acceptable.
// =============================================================================

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

// ---------------------------------------------------------------------------
// Enums (mirroring CHECK constraints)
// ---------------------------------------------------------------------------

export type UserRole             = 'coach' | 'client'
export type ClientStatus         = 'active' | 'inactive' | 'paused'
export type MovementPattern      = 'push' | 'pull' | 'squat' | 'hinge' | 'carry' | 'rotation' | 'isometric' | 'other'
export type AssignedProgramStatus = 'active' | 'completed' | 'paused' | 'cancelled'
export type SetType              = 'normal' | 'warmup' | 'dropset' | 'failure'
export type RecordType           = 'weight' | 'reps' | 'volume' | 'estimated_1rm'
export type CheckinStatus        = 'pending' | 'reviewed'
export type CoachNoteAuditAction = 'created' | 'updated' | 'deleted'
export type NotificationType     =
  | 'new_pr'
  | 'checkin_submitted'
  | 'checkin_reviewed'
  | 'program_assigned'
  | 'milestone_reached'
  | 'compliance_alert'
  | 'coach_note_added'
  | 'workout_completed'
export type PhotoSlot             = 'front' | 'side' | 'back'

// ---------------------------------------------------------------------------
// program_snapshot JSONB shape — stored in assigned_programs
// ---------------------------------------------------------------------------

export interface ProgramSnapshotExercise {
  position:     number
  exercise_id:  string
  exercise_name: string
  sets:         number
  reps:         string | null
  weight_note:  string | null
  rpe:          number | null
  rest_seconds: number | null
  notes:        string | null
}

export interface ProgramSnapshotDay {
  id:          string
  day_number:  number
  name:        string | null
  is_rest_day: boolean
  notes:       string | null
  template: {
    id:                          string
    name:                        string
    description:                 string | null
    estimated_duration_minutes:  number | null
    exercises:                   ProgramSnapshotExercise[]
  } | null
}

export interface ProgramSnapshotWeek {
  id:          string
  week_number: number
  name:        string | null
  notes:       string | null
  days:        ProgramSnapshotDay[]
}

export interface ProgramSnapshot {
  id:             string
  name:           string
  description:    string | null
  duration_weeks: number
  weeks:          ProgramSnapshotWeek[]
}

// ---------------------------------------------------------------------------
// Notification metadata shapes keyed by NotificationType
// ---------------------------------------------------------------------------

export interface NotificationMetadataMap {
  new_pr:              { exercise_id: string; exercise_name: string; record_type: RecordType; value: number; previous_value: number | null }
  checkin_submitted:   { checkin_id: string; week_start_date: string }
  checkin_reviewed:    { checkin_id: string; week_start_date: string }
  program_assigned:    { assigned_program_id: string; program_name: string; start_date: string }
  milestone_reached:   { milestone: string; value: number }
  compliance_alert:    { compliance_score: number; streak_days: number }
  coach_note_added:    { note_id: string }
  workout_completed:   { session_id: string; session_name: string; total_volume_kg: number | null }
}

// =============================================================================
// DATABASE TYPE
// =============================================================================

export type Database = {
  public: {
    Tables: {
      // -------------------------------------------------------------------
      // profiles
      // -------------------------------------------------------------------
      profiles: {
        Row: {
          id:         string
          email:      string
          full_name:  string | null
          avatar_url: string | null
          role:       UserRole
          created_at: string
          updated_at: string
        }
        Insert: {
          id:         string          // Must equal auth.uid()
          email:      string
          full_name?: string | null
          avatar_url?: string | null
          role:       UserRole
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?:         string
          email?:      string
          full_name?:  string | null
          avatar_url?: string | null
          role?:       UserRole
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'profiles_id_fkey'
            columns: ['id']
            isOneToOne: true
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // clients
      // -------------------------------------------------------------------
      clients: {
        Row: {
          id:                      string
          profile_id:              string
          coach_id:                string
          goal:                    string | null
          status:                  ClientStatus
          current_weight_kg:       number | null
          current_body_fat_pct:    number | null
          compliance_score:        number
          compliance_streak_days:  number
          onboarding_completed_at: string | null
          created_at:              string
          updated_at:              string
        }
        Insert: {
          id?:                      string
          profile_id:               string
          coach_id:                 string
          goal?:                    string | null
          status?:                  ClientStatus
          current_weight_kg?:       number | null
          current_body_fat_pct?:    number | null
          compliance_score?:        number
          compliance_streak_days?:  number
          onboarding_completed_at?: string | null
          created_at?:              string
          updated_at?:              string
        }
        Update: {
          id?:                      string
          profile_id?:              string
          coach_id?:                string
          goal?:                    string | null
          status?:                  ClientStatus
          current_weight_kg?:       number | null
          current_body_fat_pct?:    number | null
          compliance_score?:        number
          compliance_streak_days?:  number
          onboarding_completed_at?: string | null
          created_at?:              string
          updated_at?:              string
        }
        Relationships: [
          {
            foreignKeyName: 'clients_profile_id_fkey'
            columns: ['profile_id']
            isOneToOne: true
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'clients_coach_id_fkey'
            columns: ['coach_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // daily_metrics
      // -------------------------------------------------------------------
      daily_metrics: {
        Row: {
          id:                string
          client_id:         string
          date:              string      // ISO date string YYYY-MM-DD
          weight_kg:         number | null
          body_fat_pct:      number | null
          calories_consumed: number | null
          protein_g:         number | null
          carbs_g:           number | null
          fats_g:            number | null
          steps:             number | null
          sleep_hours:       number | null
          sleep_quality:     number | null
          water_ml:          number | null
          mood:              number | null
          notes:             string | null
          created_at:        string
          updated_at:        string
        }
        Insert: {
          id?:                string
          client_id:          string
          date:               string
          weight_kg?:         number | null
          body_fat_pct?:      number | null
          calories_consumed?: number | null
          protein_g?:         number | null
          carbs_g?:           number | null
          fats_g?:            number | null
          steps?:             number | null
          sleep_hours?:       number | null
          sleep_quality?:     number | null
          water_ml?:          number | null
          mood?:              number | null
          notes?:             string | null
          created_at?:        string
          updated_at?:        string
        }
        Update: {
          id?:                string
          client_id?:         string
          date?:              string
          weight_kg?:         number | null
          body_fat_pct?:      number | null
          calories_consumed?: number | null
          protein_g?:         number | null
          carbs_g?:           number | null
          fats_g?:            number | null
          steps?:             number | null
          sleep_hours?:       number | null
          sleep_quality?:     number | null
          water_ml?:          number | null
          mood?:              number | null
          notes?:             string | null
          created_at?:        string
          updated_at?:        string
        }
        Relationships: [
          {
            foreignKeyName: 'daily_metrics_client_id_fkey'
            columns: ['client_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // progress_photos
      // -------------------------------------------------------------------
      progress_photos: {
        Row: {
          id:             string
          client_id:      string
          date:           string
          slot:           PhotoSlot
          storage_path:   string
          storage_bucket: string
          notes:          string | null
          created_at:     string
          updated_at:     string
        }
        Insert: {
          id?:             string
          client_id:       string
          date:            string
          slot:            PhotoSlot
          storage_path:    string
          storage_bucket?: string
          notes?:          string | null
          created_at?:     string
          updated_at?:     string
        }
        Update: {
          id?:             string
          client_id?:      string
          date?:           string
          slot?:           PhotoSlot
          storage_path?:   string
          storage_bucket?: string
          notes?:          string | null
          created_at?:     string
          updated_at?:     string
        }
        Relationships: [
          {
            foreignKeyName: 'progress_photos_client_id_fkey'
            columns: ['client_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // exercises
      // -------------------------------------------------------------------
      exercises: {
        Row: {
          id:               string
          coach_id:         string
          name:             string
          description:      string | null
          muscle_groups:    string[]
          equipment:        string | null
          movement_pattern: MovementPattern | null
          video_url:        string | null
          thumbnail_url:    string | null
          is_public:        boolean
          is_archived:      boolean
          created_at:       string
          updated_at:       string
        }
        Insert: {
          id?:               string
          coach_id:          string
          name:              string
          description?:      string | null
          muscle_groups?:    string[]
          equipment?:        string | null
          movement_pattern?: MovementPattern | null
          video_url?:        string | null
          thumbnail_url?:    string | null
          is_public?:        boolean
          is_archived?:      boolean
          created_at?:       string
          updated_at?:       string
        }
        Update: {
          id?:               string
          coach_id?:         string
          name?:             string
          description?:      string | null
          muscle_groups?:    string[]
          equipment?:        string | null
          movement_pattern?: MovementPattern | null
          video_url?:        string | null
          thumbnail_url?:    string | null
          is_public?:        boolean
          is_archived?:      boolean
          created_at?:       string
          updated_at?:       string
        }
        Relationships: [
          {
            foreignKeyName: 'exercises_coach_id_fkey'
            columns: ['coach_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // workout_templates
      // -------------------------------------------------------------------
      workout_templates: {
        Row: {
          id:                          string
          coach_id:                    string
          name:                        string
          description:                 string | null
          estimated_duration_minutes:  number | null
          is_archived:                 boolean
          created_at:                  string
          updated_at:                  string
        }
        Insert: {
          id?:                          string
          coach_id:                     string
          name:                         string
          description?:                 string | null
          estimated_duration_minutes?:  number | null
          is_archived?:                 boolean
          created_at?:                  string
          updated_at?:                  string
        }
        Update: {
          id?:                          string
          coach_id?:                    string
          name?:                        string
          description?:                 string | null
          estimated_duration_minutes?:  number | null
          is_archived?:                 boolean
          created_at?:                  string
          updated_at?:                  string
        }
        Relationships: [
          {
            foreignKeyName: 'workout_templates_coach_id_fkey'
            columns: ['coach_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // template_exercises
      // -------------------------------------------------------------------
      template_exercises: {
        Row: {
          id:           string
          template_id:  string
          exercise_id:  string
          position:     number
          sets:         number
          reps:         string | null
          weight_note:  string | null
          rpe:          number | null
          rest_seconds: number | null
          notes:        string | null
          created_at:   string
          updated_at:   string
        }
        Insert: {
          id?:           string
          template_id:   string
          exercise_id:   string
          position:      number
          sets?:         number
          reps?:         string | null
          weight_note?:  string | null
          rpe?:          number | null
          rest_seconds?: number | null
          notes?:        string | null
          created_at?:   string
          updated_at?:   string
        }
        Update: {
          id?:           string
          template_id?:  string
          exercise_id?:  string
          position?:     number
          sets?:         number
          reps?:         string | null
          weight_note?:  string | null
          rpe?:          number | null
          rest_seconds?: number | null
          notes?:        string | null
          created_at?:   string
          updated_at?:   string
        }
        Relationships: [
          {
            foreignKeyName: 'template_exercises_template_id_fkey'
            columns: ['template_id']
            isOneToOne: false
            referencedRelation: 'workout_templates'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'template_exercises_exercise_id_fkey'
            columns: ['exercise_id']
            isOneToOne: false
            referencedRelation: 'exercises'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // programs
      // -------------------------------------------------------------------
      programs: {
        Row: {
          id:             string
          coach_id:       string
          name:           string
          description:    string | null
          duration_weeks: number
          is_archived:    boolean
          created_at:     string
          updated_at:     string
        }
        Insert: {
          id?:             string
          coach_id:        string
          name:            string
          description?:    string | null
          duration_weeks:  number
          is_archived?:    boolean
          created_at?:     string
          updated_at?:     string
        }
        Update: {
          id?:             string
          coach_id?:       string
          name?:           string
          description?:    string | null
          duration_weeks?: number
          is_archived?:    boolean
          created_at?:     string
          updated_at?:     string
        }
        Relationships: [
          {
            foreignKeyName: 'programs_coach_id_fkey'
            columns: ['coach_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // program_weeks
      // -------------------------------------------------------------------
      program_weeks: {
        Row: {
          id:          string
          program_id:  string
          week_number: number
          name:        string | null
          notes:       string | null
          created_at:  string
          updated_at:  string
        }
        Insert: {
          id?:          string
          program_id:   string
          week_number:  number
          name?:        string | null
          notes?:       string | null
          created_at?:  string
          updated_at?:  string
        }
        Update: {
          id?:          string
          program_id?:  string
          week_number?: number
          name?:        string | null
          notes?:       string | null
          created_at?:  string
          updated_at?:  string
        }
        Relationships: [
          {
            foreignKeyName: 'program_weeks_program_id_fkey'
            columns: ['program_id']
            isOneToOne: false
            referencedRelation: 'programs'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // program_days
      // -------------------------------------------------------------------
      program_days: {
        Row: {
          id:              string
          program_week_id: string
          day_number:      number
          template_id:     string | null
          name:            string | null
          is_rest_day:     boolean
          notes:           string | null
          created_at:      string
          updated_at:      string
        }
        Insert: {
          id?:              string
          program_week_id:  string
          day_number:       number
          template_id?:     string | null
          name?:            string | null
          is_rest_day?:     boolean
          notes?:           string | null
          created_at?:      string
          updated_at?:      string
        }
        Update: {
          id?:              string
          program_week_id?: string
          day_number?:      number
          template_id?:     string | null
          name?:            string | null
          is_rest_day?:     boolean
          notes?:           string | null
          created_at?:      string
          updated_at?:      string
        }
        Relationships: [
          {
            foreignKeyName: 'program_days_program_week_id_fkey'
            columns: ['program_week_id']
            isOneToOne: false
            referencedRelation: 'program_weeks'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'program_days_template_id_fkey'
            columns: ['template_id']
            isOneToOne: false
            referencedRelation: 'workout_templates'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // assigned_programs
      // -------------------------------------------------------------------
      assigned_programs: {
        Row: {
          id:               string
          client_id:        string
          program_id:       string
          assigned_by:      string
          program_snapshot: Json    // Cast to ProgramSnapshot at the call-site
          start_date:       string
          end_date:         string | null
          status:           AssignedProgramStatus
          current_week:     number
          current_day:      number
          notes:            string | null
          created_at:       string
          updated_at:       string
        }
        Insert: {
          id?:               string
          client_id:         string
          program_id:        string
          assigned_by:       string
          program_snapshot:  Json
          start_date:        string
          end_date?:         string | null
          status?:           AssignedProgramStatus
          current_week?:     number
          current_day?:      number
          notes?:            string | null
          created_at?:       string
          updated_at?:       string
        }
        Update: {
          id?:               string
          client_id?:        string
          program_id?:       string
          assigned_by?:      string
          program_snapshot?: Json
          start_date?:       string
          end_date?:         string | null
          status?:           AssignedProgramStatus
          current_week?:     number
          current_day?:      number
          notes?:            string | null
          created_at?:       string
          updated_at?:       string
        }
        Relationships: [
          {
            foreignKeyName: 'assigned_programs_client_id_fkey'
            columns: ['client_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'assigned_programs_program_id_fkey'
            columns: ['program_id']
            isOneToOne: false
            referencedRelation: 'programs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'assigned_programs_assigned_by_fkey'
            columns: ['assigned_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // workout_sessions
      // -------------------------------------------------------------------
      workout_sessions: {
        Row: {
          id:                  string
          client_id:           string
          assigned_program_id: string | null
          program_day_id:      string | null
          name:                string
          started_at:          string
          completed_at:        string | null
          duration_seconds:    number | null
          total_volume_kg:     number | null
          notes:               string | null
          rating:              number | null
          created_at:          string
          updated_at:          string
        }
        Insert: {
          id?:                  string
          client_id:            string
          assigned_program_id?: string | null
          program_day_id?:      string | null
          name:                 string
          started_at:           string
          completed_at?:        string | null
          duration_seconds?:    number | null
          total_volume_kg?:     number | null
          notes?:               string | null
          rating?:              number | null
          created_at?:          string
          updated_at?:          string
        }
        Update: {
          id?:                  string
          client_id?:           string
          assigned_program_id?: string | null
          program_day_id?:      string | null
          name?:                string
          started_at?:          string
          completed_at?:        string | null
          duration_seconds?:    number | null
          total_volume_kg?:     number | null
          notes?:               string | null
          rating?:              number | null
          created_at?:          string
          updated_at?:          string
        }
        Relationships: [
          {
            foreignKeyName: 'workout_sessions_client_id_fkey'
            columns: ['client_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'workout_sessions_assigned_program_id_fkey'
            columns: ['assigned_program_id']
            isOneToOne: false
            referencedRelation: 'assigned_programs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'workout_sessions_program_day_id_fkey'
            columns: ['program_day_id']
            isOneToOne: false
            referencedRelation: 'program_days'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // exercise_logs
      // -------------------------------------------------------------------
      exercise_logs: {
        Row: {
          id:               string
          session_id:       string
          exercise_id:      string
          position:         number
          set_number:       number
          set_type:         SetType
          weight_kg:        number | null
          reps:             number | null
          duration_seconds: number | null
          distance_m:       number | null
          rpe:              number | null
          is_pr:            boolean
          notes:            string | null
          created_at:       string
          updated_at:       string
        }
        Insert: {
          id?:               string
          session_id:        string
          exercise_id:       string
          position:          number
          set_number:        number
          set_type?:         SetType
          weight_kg?:        number | null
          reps?:             number | null
          duration_seconds?: number | null
          distance_m?:       number | null
          rpe?:              number | null
          is_pr?:            boolean
          notes?:            string | null
          created_at?:       string
          updated_at?:       string
        }
        Update: {
          id?:               string
          session_id?:       string
          exercise_id?:      string
          position?:         number
          set_number?:       number
          set_type?:         SetType
          weight_kg?:        number | null
          reps?:             number | null
          duration_seconds?: number | null
          distance_m?:       number | null
          rpe?:              number | null
          is_pr?:            boolean
          notes?:            string | null
          created_at?:       string
          updated_at?:       string
        }
        Relationships: [
          {
            foreignKeyName: 'exercise_logs_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'workout_sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'exercise_logs_exercise_id_fkey'
            columns: ['exercise_id']
            isOneToOne: false
            referencedRelation: 'exercises'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // personal_records
      // -------------------------------------------------------------------
      personal_records: {
        Row: {
          id:              string
          client_id:       string
          exercise_id:     string
          exercise_log_id: string
          record_type:     RecordType
          value:           number
          previous_value:  number | null
          achieved_at:     string
          created_at:      string
        }
        Insert: {
          id?:              string
          client_id:        string
          exercise_id:      string
          exercise_log_id:  string
          record_type:      RecordType
          value:            number
          previous_value?:  number | null
          achieved_at?:     string
          created_at?:      string
        }
        Update: {
          id?:              string
          client_id?:       string
          exercise_id?:     string
          exercise_log_id?: string
          record_type?:     RecordType
          value?:           number
          previous_value?:  number | null
          achieved_at?:     string
          created_at?:      string
        }
        Relationships: [
          {
            foreignKeyName: 'personal_records_client_id_fkey'
            columns: ['client_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'personal_records_exercise_id_fkey'
            columns: ['exercise_id']
            isOneToOne: false
            referencedRelation: 'exercises'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'personal_records_exercise_log_id_fkey'
            columns: ['exercise_log_id']
            isOneToOne: false
            referencedRelation: 'exercise_logs'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // weekly_checkins
      // -------------------------------------------------------------------
      weekly_checkins: {
        Row: {
          id:                       string
          client_id:                string
          week_start_date:          string
          energy_level:             number | null
          stress_level:             number | null
          sleep_quality:            number | null
          adherence_nutrition:      number | null
          adherence_training:       number | null
          avg_weight_kg:            number | null
          avg_calories:             number | null
          avg_steps:                number | null
          avg_sleep_hours:          number | null
          total_workouts_completed: number
          wins:                     string | null
          struggles:                string | null
          questions:                string | null
          coach_response:           string | null
          coach_responded_at:       string | null
          status:                   CheckinStatus
          created_at:               string
          updated_at:               string
        }
        Insert: {
          id?:                       string
          client_id:                 string
          week_start_date:           string
          energy_level?:             number | null
          stress_level?:             number | null
          sleep_quality?:            number | null
          adherence_nutrition?:      number | null
          adherence_training?:       number | null
          avg_weight_kg?:            number | null
          avg_calories?:             number | null
          avg_steps?:                number | null
          avg_sleep_hours?:          number | null
          total_workouts_completed?: number
          wins?:                     string | null
          struggles?:                string | null
          questions?:                string | null
          coach_response?:           string | null
          coach_responded_at?:       string | null
          status?:                   CheckinStatus
          created_at?:               string
          updated_at?:               string
        }
        Update: {
          id?:                       string
          client_id?:                string
          week_start_date?:          string
          energy_level?:             number | null
          stress_level?:             number | null
          sleep_quality?:            number | null
          adherence_nutrition?:      number | null
          adherence_training?:       number | null
          avg_weight_kg?:            number | null
          avg_calories?:             number | null
          avg_steps?:                number | null
          avg_sleep_hours?:          number | null
          total_workouts_completed?: number
          wins?:                     string | null
          struggles?:                string | null
          questions?:                string | null
          coach_response?:           string | null
          coach_responded_at?:       string | null
          status?:                   CheckinStatus
          created_at?:               string
          updated_at?:               string
        }
        Relationships: [
          {
            foreignKeyName: 'weekly_checkins_client_id_fkey'
            columns: ['client_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // coach_notes
      // -------------------------------------------------------------------
      coach_notes: {
        Row: {
          id:         string
          coach_id:   string
          client_id:  string
          content:    string
          is_pinned:  boolean
          deleted_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?:         string
          coach_id:    string
          client_id:   string
          content:     string
          is_pinned?:  boolean
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?:         string
          coach_id?:   string
          client_id?:  string
          content?:    string
          is_pinned?:  boolean
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'coach_notes_coach_id_fkey'
            columns: ['coach_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'coach_notes_client_id_fkey'
            columns: ['client_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // coach_notes_audit  (append-only)
      // -------------------------------------------------------------------
      coach_notes_audit: {
        Row: {
          id:          string
          note_id:     string
          action:      CoachNoteAuditAction
          old_content: string | null
          new_content: string | null
          changed_by:  string
          changed_at:  string
        }
        Insert: {
          id?:          string
          note_id:      string
          action:       CoachNoteAuditAction
          old_content?: string | null
          new_content?: string | null
          changed_by:   string
          changed_at?:  string
        }
        Update: {
          // Audit rows should never be updated; this type is here for completeness only
          id?:          string
          note_id?:     string
          action?:      CoachNoteAuditAction
          old_content?: string | null
          new_content?: string | null
          changed_by?:  string
          changed_at?:  string
        }
        Relationships: [
          {
            foreignKeyName: 'coach_notes_audit_note_id_fkey'
            columns: ['note_id']
            isOneToOne: false
            referencedRelation: 'coach_notes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'coach_notes_audit_changed_by_fkey'
            columns: ['changed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }

      // -------------------------------------------------------------------
      // notifications
      // -------------------------------------------------------------------
      notifications: {
        Row: {
          id:           string
          recipient_id: string
          sender_id:    string | null
          type:         NotificationType
          title:        string
          body:         string
          metadata:     Json
          is_read:      boolean
          read_at:      string | null
          created_at:   string
        }
        Insert: {
          id?:           string
          recipient_id:  string
          sender_id?:    string | null
          type:          NotificationType
          title:         string
          body:          string
          metadata?:     Json
          is_read?:      boolean
          read_at?:      string | null
          created_at?:   string
        }
        Update: {
          id?:           string
          recipient_id?: string
          sender_id?:    string | null
          type?:         NotificationType
          title?:        string
          body?:         string
          metadata?:     Json
          is_read?:      boolean
          read_at?:      string | null
          created_at?:   string
        }
        Relationships: [
          {
            foreignKeyName: 'notifications_recipient_id_fkey'
            columns: ['recipient_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notifications_sender_id_fkey'
            columns: ['sender_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          }
        ]
      }
    }

    Views: {
      [_ in never]: never
    }

    Functions: {
      is_coach: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      current_client_id: {
        Args: Record<PropertyKey, never>
        Returns: string | null
      }
      coach_owns_client: {
        Args: { p_client_id: string }
        Returns: boolean
      }
      client_owns_session: {
        Args: { p_session_id: string }
        Returns: boolean
      }
    }

    Enums: {
      [_ in never]: never
    }

    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// =============================================================================
// TABLE ROW / INSERT / UPDATE HELPERS
// Usage: Tables<'profiles'>, TablesInsert<'clients'>, TablesUpdate<'exercises'>
// =============================================================================

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']

export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert']

export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update']

// Convenience aliases for the most-used row types
export type Profile         = Tables<'profiles'>
export type Client          = Tables<'clients'>
export type DailyMetric     = Tables<'daily_metrics'>
export type ProgressPhoto   = Tables<'progress_photos'>
export type Exercise        = Tables<'exercises'>
export type WorkoutTemplate = Tables<'workout_templates'>
export type TemplateExercise = Tables<'template_exercises'>
export type Program         = Tables<'programs'>
export type ProgramWeek     = Tables<'program_weeks'>
export type ProgramDay      = Tables<'program_days'>
export type AssignedProgram = Tables<'assigned_programs'>
export type WorkoutSession  = Tables<'workout_sessions'>
export type ExerciseLog     = Tables<'exercise_logs'>
export type PersonalRecord  = Tables<'personal_records'>
export type WeeklyCheckin   = Tables<'weekly_checkins'>
export type CoachNote       = Tables<'coach_notes'>
export type CoachNoteAudit  = Tables<'coach_notes_audit'>
export type Notification    = Tables<'notifications'>
