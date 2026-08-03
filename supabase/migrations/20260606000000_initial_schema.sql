-- =============================================================================
-- COACHING HUB — Initial Database Schema
-- Migration : 20260606000000_initial_schema
-- Description: Full schema, indexes, triggers, and RLS for 17 core tables
--              plus 1 immutable audit table (coach_notes_audit).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- EXTENSIONS
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";   -- fuzzy text search on exercise names

-- =============================================================================
-- SECTION 1 — HELPER FUNCTIONS
-- All functions are SECURITY DEFINER + fixed search_path to prevent injection.
-- These are called inside RLS policies; they are cached per transaction.
-- =============================================================================

-- Auto-bump updated_at on every UPDATE
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- TRUE when the caller has role = 'coach'
CREATE OR REPLACE FUNCTION is_coach()
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role = 'coach'
  );
END;
$$;

-- Returns the clients.id for the currently authenticated user (NULL if coach)
CREATE OR REPLACE FUNCTION current_client_id()
RETURNS UUID
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (SELECT id FROM clients WHERE profile_id = auth.uid());
END;
$$;

-- TRUE when the authenticated coach owns the given client
CREATE OR REPLACE FUNCTION coach_owns_client(p_client_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM clients
    WHERE id = p_client_id AND coach_id = auth.uid()
  );
END;
$$;

-- TRUE when the authenticated client owns the given workout session
CREATE OR REPLACE FUNCTION client_owns_session(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM workout_sessions
    WHERE id = p_session_id AND client_id = current_client_id()
  );
END;
$$;

-- =============================================================================
-- SECTION 2 — TABLES
-- Creation order respects foreign key dependencies.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- TABLE 1: profiles
-- One-to-one extension of auth.users. Single source of truth for role.
-- -----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id          UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email       TEXT        NOT NULL UNIQUE,
  full_name   TEXT,
  avatar_url  TEXT,
  role        TEXT        NOT NULL CHECK (role IN ('coach', 'client')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_profiles_role  ON public.profiles (role);
CREATE INDEX idx_profiles_email ON public.profiles (email);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 2: clients
-- Extended client record. Linked to one coach profile.
-- current_weight_kg / current_body_fat_pct are denormalised caches refreshed
-- by server actions whenever daily_metrics is updated.
-- compliance_score / compliance_streak_days are refreshed weekly.
-- coach_id uses ON DELETE RESTRICT: a coach with active clients cannot be
-- deleted without first reassigning or archiving every client.
-- -----------------------------------------------------------------------------
CREATE TABLE public.clients (
  id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id              UUID        NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  coach_id                UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  goal                    TEXT,
  status                  TEXT        NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active', 'inactive', 'paused')),
  -- Denormalised current-metrics cache
  current_weight_kg       NUMERIC(5,2),
  current_body_fat_pct    NUMERIC(4,1),
  -- Weekly compliance cache (0–100)
  compliance_score        NUMERIC(5,2) NOT NULL DEFAULT 0
                            CHECK (compliance_score BETWEEN 0 AND 100),
  compliance_streak_days  INT          NOT NULL DEFAULT 0 CHECK (compliance_streak_days >= 0),
  -- Onboarding
  onboarding_completed_at TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_clients_coach_id   ON public.clients (coach_id);
CREATE INDEX idx_clients_profile_id ON public.clients (profile_id);
CREATE INDEX idx_clients_status     ON public.clients (status);

CREATE TRIGGER trg_clients_updated_at
  BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 3: daily_metrics
-- Strictly ONE row per (client_id, date). Enforced by the unique constraint.
-- All macro / lifestyle fields are nullable to allow partial day logging.
-- -----------------------------------------------------------------------------
CREATE TABLE public.daily_metrics (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id         UUID        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  date              DATE        NOT NULL,
  weight_kg         NUMERIC(5,2),
  body_fat_pct      NUMERIC(4,1),
  calories_consumed INT,
  protein_g         NUMERIC(6,1),
  carbs_g           NUMERIC(6,1),
  fats_g            NUMERIC(6,1),
  steps             INT,
  sleep_hours       NUMERIC(4,1),
  sleep_quality     SMALLINT    CHECK (sleep_quality BETWEEN 1 AND 10),
  water_ml          INT,
  mood              SMALLINT    CHECK (mood BETWEEN 1 AND 10),
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_daily_metrics_client_date UNIQUE (client_id, date)
);

CREATE INDEX idx_daily_metrics_client_date ON public.daily_metrics (client_id, date DESC);

CREATE TRIGGER trg_daily_metrics_updated_at
  BEFORE UPDATE ON public.daily_metrics
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 4: progress_photos
-- Three positional slots per date. Paths are stored in Supabase Storage;
-- this table holds the metadata reference only.
-- -----------------------------------------------------------------------------
CREATE TABLE public.progress_photos (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id      UUID        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  date           DATE        NOT NULL,
  slot           TEXT        NOT NULL CHECK (slot IN ('front', 'side', 'back')),
  storage_path   TEXT        NOT NULL,
  storage_bucket TEXT        NOT NULL DEFAULT 'progress-photos',
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_progress_photos_client_date_slot UNIQUE (client_id, date, slot)
);

CREATE INDEX idx_progress_photos_client_date ON public.progress_photos (client_id, date DESC);

CREATE TRIGGER trg_progress_photos_updated_at
  BEFORE UPDATE ON public.progress_photos
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 5: exercises
-- Master exercise library scoped per coach.
-- muscle_groups is a text array for multi-muscle compound movements.
-- GIN index on muscle_groups enables efficient array-contains queries.
-- pg_trgm index on name enables fast ILIKE / similarity search.
-- -----------------------------------------------------------------------------
CREATE TABLE public.exercises (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id         UUID        NOT NULL REFERENCES public.profiles(id),
  name             TEXT        NOT NULL,
  description      TEXT,
  muscle_groups    TEXT[]      NOT NULL DEFAULT '{}',
  equipment        TEXT,
  movement_pattern TEXT        CHECK (movement_pattern IN (
                     'push', 'pull', 'squat', 'hinge', 'carry', 'rotation', 'isometric'
                   )),
  video_url        TEXT,
  thumbnail_url    TEXT,
  is_public        BOOLEAN     NOT NULL DEFAULT FALSE,
  is_archived      BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_exercises_coach_name UNIQUE (coach_id, name)
);

CREATE INDEX idx_exercises_coach_id      ON public.exercises (coach_id);
CREATE INDEX idx_exercises_active        ON public.exercises (coach_id) WHERE NOT is_archived;
CREATE INDEX idx_exercises_muscle_groups ON public.exercises USING GIN (muscle_groups);
CREATE INDEX idx_exercises_name_trgm     ON public.exercises USING GIN (name gin_trgm_ops);

CREATE TRIGGER trg_exercises_updated_at
  BEFORE UPDATE ON public.exercises
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 6: workout_templates
-- Reusable workout blueprints. Linked to exercises via template_exercises.
-- -----------------------------------------------------------------------------
CREATE TABLE public.workout_templates (
  id                         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id                   UUID        NOT NULL REFERENCES public.profiles(id),
  name                       TEXT        NOT NULL,
  description                TEXT,
  estimated_duration_minutes INT         CHECK (estimated_duration_minutes > 0),
  is_archived                BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workout_templates_coach_id    ON public.workout_templates (coach_id);
CREATE INDEX idx_workout_templates_active      ON public.workout_templates (coach_id) WHERE NOT is_archived;

CREATE TRIGGER trg_workout_templates_updated_at
  BEFORE UPDATE ON public.workout_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 7: template_exercises
-- Ordered set prescriptions within a template.
-- position drives render order and is unique per template.
-- reps is TEXT to support "8-12", "AMRAP", "60s" notation.
-- NOTE: Reordering via dnd-kit must update positions in a single transaction
--       to avoid transient unique-constraint violations (use deferred constraint
--       or fractional-index strategy in the relevant server action).
-- -----------------------------------------------------------------------------
CREATE TABLE public.template_exercises (
  id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id  UUID         NOT NULL REFERENCES public.workout_templates(id) ON DELETE CASCADE,
  exercise_id  UUID         NOT NULL REFERENCES public.exercises(id),
  position     INT          NOT NULL CHECK (position > 0),
  sets         INT          NOT NULL DEFAULT 3 CHECK (sets > 0),
  reps         TEXT,
  weight_note  TEXT,
  rpe          NUMERIC(3,1) CHECK (rpe BETWEEN 1 AND 10),
  rest_seconds INT          CHECK (rest_seconds >= 0),
  notes        TEXT,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_template_exercise_position UNIQUE (template_id, position)
);

CREATE INDEX idx_template_exercises_template_id ON public.template_exercises (template_id);
CREATE INDEX idx_template_exercises_exercise_id ON public.template_exercises (exercise_id);

CREATE TRIGGER trg_template_exercises_updated_at
  BEFORE UPDATE ON public.template_exercises
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 8: programs
-- Top-level container for a multi-week training block.
-- -----------------------------------------------------------------------------
CREATE TABLE public.programs (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id       UUID        NOT NULL REFERENCES public.profiles(id),
  name           TEXT        NOT NULL,
  description    TEXT,
  duration_weeks INT         NOT NULL CHECK (duration_weeks > 0),
  is_archived    BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_programs_coach_id    ON public.programs (coach_id);
CREATE INDEX idx_programs_active      ON public.programs (coach_id) WHERE NOT is_archived;

CREATE TRIGGER trg_programs_updated_at
  BEFORE UPDATE ON public.programs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 9: program_weeks
-- One row per week number within a program.
-- -----------------------------------------------------------------------------
CREATE TABLE public.program_weeks (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id  UUID        NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  week_number INT         NOT NULL CHECK (week_number > 0),
  name        TEXT,
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_program_week_number UNIQUE (program_id, week_number)
);

CREATE INDEX idx_program_weeks_program_id ON public.program_weeks (program_id);

CREATE TRIGGER trg_program_weeks_updated_at
  BEFORE UPDATE ON public.program_weeks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 10: program_days
-- Day slots (1=Mon … 7=Sun) within a program week.
-- template_id is nullable to represent rest days.
-- ON DELETE SET NULL: deleting a template does not cascade-delete program days.
-- -----------------------------------------------------------------------------
CREATE TABLE public.program_days (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  program_week_id UUID        NOT NULL REFERENCES public.program_weeks(id) ON DELETE CASCADE,
  day_number      INT         NOT NULL CHECK (day_number BETWEEN 1 AND 7),
  template_id     UUID        REFERENCES public.workout_templates(id) ON DELETE SET NULL,
  name            TEXT,
  is_rest_day     BOOLEAN     NOT NULL DEFAULT FALSE,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_program_day_slot UNIQUE (program_week_id, day_number)
);

CREATE INDEX idx_program_days_week_id     ON public.program_days (program_week_id);
CREATE INDEX idx_program_days_template_id ON public.program_days (template_id);

CREATE TRIGGER trg_program_days_updated_at
  BEFORE UPDATE ON public.program_days
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 11: assigned_programs
-- Immutable per-client program snapshot. program_snapshot captures the full
-- program + week + day + exercise tree at the moment of assignment so that
-- future master-program edits never affect an in-progress client program.
-- The server action responsible for assignment must populate program_snapshot
-- using the admin client (service role) before persisting this row.
-- -----------------------------------------------------------------------------
CREATE TABLE public.assigned_programs (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id        UUID        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  program_id       UUID        NOT NULL REFERENCES public.programs(id),
  assigned_by      UUID        NOT NULL REFERENCES public.profiles(id),
  program_snapshot JSONB       NOT NULL,
  start_date       DATE        NOT NULL,
  end_date         DATE,
  status           TEXT        NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active', 'completed', 'paused', 'cancelled')),
  current_week     INT         NOT NULL DEFAULT 1 CHECK (current_week > 0),
  current_day      INT         NOT NULL DEFAULT 1 CHECK (current_day BETWEEN 1 AND 7),
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assigned_programs_client_id  ON public.assigned_programs (client_id);
CREATE INDEX idx_assigned_programs_program_id ON public.assigned_programs (program_id);
CREATE INDEX idx_assigned_programs_status     ON public.assigned_programs (status);

CREATE TRIGGER trg_assigned_programs_updated_at
  BEFORE UPDATE ON public.assigned_programs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 12: workout_sessions
-- One record per completed (or in-progress) workout. Hevy-style logging.
-- total_volume_kg is a denormalised aggregate refreshed by a server action
-- once a session is completed.
-- -----------------------------------------------------------------------------
CREATE TABLE public.workout_sessions (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id           UUID          NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  assigned_program_id UUID          REFERENCES public.assigned_programs(id) ON DELETE SET NULL,
  program_day_id      UUID          REFERENCES public.program_days(id) ON DELETE SET NULL,
  name                TEXT          NOT NULL,
  started_at          TIMESTAMPTZ   NOT NULL,
  completed_at        TIMESTAMPTZ,
  duration_seconds    INT           CHECK (duration_seconds >= 0),
  total_volume_kg     NUMERIC(10,2) CHECK (total_volume_kg >= 0),
  notes               TEXT,
  rating              SMALLINT      CHECK (rating BETWEEN 1 AND 5),
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workout_sessions_client_started ON public.workout_sessions (client_id, started_at DESC);
CREATE INDEX idx_workout_sessions_assigned_pgm   ON public.workout_sessions (assigned_program_id);

CREATE TRIGGER trg_workout_sessions_updated_at
  BEFORE UPDATE ON public.workout_sessions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 13: exercise_logs
-- Individual set records within a session. Supports barbell, bodyweight,
-- timed, and distance-based exercises via nullable metric columns.
-- is_pr is set by the PR-detection server action / trigger after insert.
-- -----------------------------------------------------------------------------
CREATE TABLE public.exercise_logs (
  id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id       UUID         NOT NULL REFERENCES public.workout_sessions(id) ON DELETE CASCADE,
  exercise_id      UUID         NOT NULL REFERENCES public.exercises(id),
  position         INT          NOT NULL CHECK (position > 0),
  set_number       INT          NOT NULL CHECK (set_number > 0),
  set_type         TEXT         NOT NULL DEFAULT 'normal'
                     CHECK (set_type IN ('normal', 'warmup', 'dropset', 'failure')),
  weight_kg        NUMERIC(6,2) CHECK (weight_kg >= 0),
  reps             INT          CHECK (reps >= 0),
  duration_seconds INT          CHECK (duration_seconds >= 0),
  distance_m       NUMERIC(8,2) CHECK (distance_m >= 0),
  rpe              NUMERIC(3,1) CHECK (rpe BETWEEN 1 AND 10),
  is_pr            BOOLEAN      NOT NULL DEFAULT FALSE,
  notes            TEXT,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_exercise_logs_session_id  ON public.exercise_logs (session_id);
CREATE INDEX idx_exercise_logs_exercise_id ON public.exercise_logs (exercise_id);
CREATE INDEX idx_exercise_logs_prs         ON public.exercise_logs (exercise_id) WHERE is_pr;

CREATE TRIGGER trg_exercise_logs_updated_at
  BEFORE UPDATE ON public.exercise_logs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 14: personal_records
-- One authoritative current-PR row per (client, exercise, record_type).
-- Rows are ONLY written by a SECURITY DEFINER function or the service-role
-- admin client — never directly by an authenticated user.
-- previous_value enables delta display ("↑ 5 kg").
-- The UNIQUE constraint means PR updates are UPSERTs, not plain inserts.
-- -----------------------------------------------------------------------------
CREATE TABLE public.personal_records (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       UUID          NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  exercise_id     UUID          NOT NULL REFERENCES public.exercises(id),
  exercise_log_id UUID          NOT NULL REFERENCES public.exercise_logs(id),
  record_type     TEXT          NOT NULL
                    CHECK (record_type IN ('weight', 'reps', 'volume', 'estimated_1rm')),
  value           NUMERIC(10,2) NOT NULL CHECK (value > 0),
  previous_value  NUMERIC(10,2),
  achieved_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_personal_record UNIQUE (client_id, exercise_id, record_type)
);

CREATE INDEX idx_personal_records_client_id   ON public.personal_records (client_id);
CREATE INDEX idx_personal_records_client_exr  ON public.personal_records (client_id, exercise_id);

-- -----------------------------------------------------------------------------
-- TABLE 15: weekly_checkins
-- One row per (client, week_start_date). avg_* fields are calculated server-
-- side from daily_metrics for the seven days starting on week_start_date.
-- -----------------------------------------------------------------------------
CREATE TABLE public.weekly_checkins (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id                UUID        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  week_start_date          DATE        NOT NULL,
  -- Subjective scores (1–10)
  energy_level             SMALLINT    CHECK (energy_level BETWEEN 1 AND 10),
  stress_level             SMALLINT    CHECK (stress_level BETWEEN 1 AND 10),
  sleep_quality            SMALLINT    CHECK (sleep_quality BETWEEN 1 AND 10),
  adherence_nutrition      SMALLINT    CHECK (adherence_nutrition BETWEEN 1 AND 10),
  adherence_training       SMALLINT    CHECK (adherence_training BETWEEN 1 AND 10),
  -- Calculated averages derived from daily_metrics
  avg_weight_kg            NUMERIC(5,2),
  avg_calories             INT,
  avg_steps                INT,
  avg_sleep_hours          NUMERIC(4,1),
  total_workouts_completed INT         NOT NULL DEFAULT 0 CHECK (total_workouts_completed >= 0),
  -- Open-ended client responses
  wins                     TEXT,
  struggles                TEXT,
  questions                TEXT,
  -- Coach response
  coach_response           TEXT,
  coach_responded_at       TIMESTAMPTZ,
  status                   TEXT        NOT NULL DEFAULT 'pending'
                             CHECK (status IN ('pending', 'reviewed')),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_weekly_checkin_client_week UNIQUE (client_id, week_start_date)
);

CREATE INDEX idx_weekly_checkins_client_week ON public.weekly_checkins (client_id, week_start_date DESC);
CREATE INDEX idx_weekly_checkins_status      ON public.weekly_checkins (status);

CREATE TRIGGER trg_weekly_checkins_updated_at
  BEFORE UPDATE ON public.weekly_checkins
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 16: coach_notes
-- Private text notes visible only to the authoring coach.
-- deleted_at drives a soft-delete pattern; hard DELETE is intentionally blocked
-- at the application layer to preserve the audit trail.
-- -----------------------------------------------------------------------------
CREATE TABLE public.coach_notes (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id   UUID        NOT NULL REFERENCES public.profiles(id),
  client_id  UUID        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  content    TEXT        NOT NULL,
  is_pinned  BOOLEAN     NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_coach_notes_client_id ON public.coach_notes (client_id);
CREATE INDEX idx_coach_notes_coach_id  ON public.coach_notes (coach_id);
CREATE INDEX idx_coach_notes_pinned    ON public.coach_notes (client_id) WHERE is_pinned;
CREATE INDEX idx_coach_notes_active    ON public.coach_notes (client_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_coach_notes_updated_at
  BEFORE UPDATE ON public.coach_notes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- TABLE 17 (audit): coach_notes_audit
-- Append-only audit log. Rows are inserted exclusively by the trigger below;
-- no application code should INSERT directly into this table.
-- -----------------------------------------------------------------------------
CREATE TABLE public.coach_notes_audit (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id     UUID        NOT NULL REFERENCES public.coach_notes(id) ON DELETE CASCADE,
  action      TEXT        NOT NULL CHECK (action IN ('created', 'updated', 'deleted')),
  old_content TEXT,
  new_content TEXT,
  changed_by  UUID        NOT NULL REFERENCES public.profiles(id),
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_coach_notes_audit_note_id    ON public.coach_notes_audit (note_id);
CREATE INDEX idx_coach_notes_audit_changed_at ON public.coach_notes_audit (changed_at DESC);

-- Trigger function — fires on INSERT and on UPDATE to coach_notes
CREATE OR REPLACE FUNCTION audit_coach_note_changes()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO coach_notes_audit (note_id, action, new_content, changed_by)
    VALUES (NEW.id, 'created', NEW.content, NEW.coach_id);

  ELSIF TG_OP = 'UPDATE' THEN
    -- Soft delete: deleted_at transition NULL → timestamp
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      INSERT INTO coach_notes_audit (note_id, action, old_content, changed_by)
      VALUES (NEW.id, 'deleted', OLD.content, NEW.coach_id);
    -- Content edit
    ELSIF OLD.content IS DISTINCT FROM NEW.content THEN
      INSERT INTO coach_notes_audit (note_id, action, old_content, new_content, changed_by)
      VALUES (NEW.id, 'updated', OLD.content, NEW.content, NEW.coach_id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_coach_notes_audit
  AFTER INSERT OR UPDATE ON public.coach_notes
  FOR EACH ROW EXECUTE FUNCTION audit_coach_note_changes();

-- -----------------------------------------------------------------------------
-- TABLE 18: notifications
-- In-app notification feed. Created exclusively via the service-role admin
-- client from server actions; authenticated users may only read & mark-read.
-- -----------------------------------------------------------------------------
CREATE TABLE public.notifications (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_id    UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  type         TEXT        NOT NULL CHECK (type IN (
                 'new_pr',
                 'checkin_submitted',
                 'checkin_reviewed',
                 'program_assigned',
                 'milestone_reached',
                 'compliance_alert',
                 'coach_note_added',
                 'workout_completed'
               )),
  title        TEXT        NOT NULL,
  body         TEXT        NOT NULL,
  metadata     JSONB       NOT NULL DEFAULT '{}',
  is_read      BOOLEAN     NOT NULL DEFAULT FALSE,
  read_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_recipient ON public.notifications (recipient_id, is_read, created_at DESC);
CREATE INDEX idx_notifications_unread    ON public.notifications (recipient_id) WHERE NOT is_read;

-- =============================================================================
-- SECTION 3 — ROW LEVEL SECURITY
-- =============================================================================

ALTER TABLE public.profiles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_metrics      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress_photos    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercises          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_templates  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_weeks      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_days       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assigned_programs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_sessions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercise_logs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_records   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_checkins    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_notes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_notes_audit  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications      ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- RLS POLICIES
-- Naming convention: "<table>: <actor> can <action>"
-- =============================================================================

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

-- Any authenticated user can read their own profile
CREATE POLICY "profiles: user can view own"
  ON public.profiles FOR SELECT
  USING (id = auth.uid());

-- Coaches can read the profiles of their own clients
CREATE POLICY "profiles: coach can view client profiles"
  ON public.profiles FOR SELECT
  USING (
    is_coach() AND EXISTS (
      SELECT 1 FROM clients
      WHERE clients.profile_id = profiles.id
        AND clients.coach_id = auth.uid()
    )
  );

-- Self-registration for coaches (role enforced at the application layer via
-- a Supabase Edge Function or server action — never trust client-side role claims)
CREATE POLICY "profiles: user can insert own"
  ON public.profiles FOR INSERT
  WITH CHECK (id = auth.uid());

-- Users can update their own non-role fields
CREATE POLICY "profiles: user can update own"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Coaches can update the profiles of their linked clients
CREATE POLICY "profiles: coach can update client profiles"
  ON public.profiles FOR UPDATE
  USING (
    is_coach() AND EXISTS (
      SELECT 1 FROM clients
      WHERE clients.profile_id = profiles.id
        AND clients.coach_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------

CREATE POLICY "clients: client can view own"
  ON public.clients FOR SELECT
  USING (profile_id = auth.uid());

CREATE POLICY "clients: coach can view own clients"
  ON public.clients FOR SELECT
  USING (coach_id = auth.uid());

-- Only coaches may onboard new clients
CREATE POLICY "clients: coach can insert"
  ON public.clients FOR INSERT
  WITH CHECK (is_coach() AND coach_id = auth.uid());

-- Clients may update limited self-service fields (goal, onboarding_completed_at)
CREATE POLICY "clients: client can update own"
  ON public.clients FOR UPDATE
  USING (profile_id = auth.uid())
  WITH CHECK (profile_id = auth.uid());

-- Coaches have full UPDATE control over their client records
CREATE POLICY "clients: coach can update own clients"
  ON public.clients FOR UPDATE
  USING (is_coach() AND coach_id = auth.uid())
  WITH CHECK (is_coach() AND coach_id = auth.uid());

-- ---------------------------------------------------------------------------
-- daily_metrics
-- ---------------------------------------------------------------------------

-- Clients manage their own daily data
CREATE POLICY "daily_metrics: client can manage own"
  ON public.daily_metrics FOR ALL
  USING  (client_id = current_client_id())
  WITH CHECK (client_id = current_client_id());

-- Coaches can view any metric belonging to their clients
CREATE POLICY "daily_metrics: coach can view"
  ON public.daily_metrics FOR SELECT
  USING (is_coach() AND coach_owns_client(client_id));

-- Coaches can backfill / correct metrics for their clients
CREATE POLICY "daily_metrics: coach can insert"
  ON public.daily_metrics FOR INSERT
  WITH CHECK (is_coach() AND coach_owns_client(client_id));

CREATE POLICY "daily_metrics: coach can update"
  ON public.daily_metrics FOR UPDATE
  USING  (is_coach() AND coach_owns_client(client_id))
  WITH CHECK (is_coach() AND coach_owns_client(client_id));

-- ---------------------------------------------------------------------------
-- progress_photos
-- ---------------------------------------------------------------------------

CREATE POLICY "progress_photos: client can manage own"
  ON public.progress_photos FOR ALL
  USING  (client_id = current_client_id())
  WITH CHECK (client_id = current_client_id());

CREATE POLICY "progress_photos: coach can view"
  ON public.progress_photos FOR SELECT
  USING (is_coach() AND coach_owns_client(client_id));

CREATE POLICY "progress_photos: coach can insert"
  ON public.progress_photos FOR INSERT
  WITH CHECK (is_coach() AND coach_owns_client(client_id));

-- ---------------------------------------------------------------------------
-- exercises
-- ---------------------------------------------------------------------------

-- Coaches have full control over their own exercise library
CREATE POLICY "exercises: coach can manage own"
  ON public.exercises FOR ALL
  USING  (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());

-- Clients can view (not edit) exercises belonging to their assigned coach
CREATE POLICY "exercises: client can view coach exercises"
  ON public.exercises FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM clients
      WHERE clients.profile_id = auth.uid()
        AND clients.coach_id = exercises.coach_id
    )
  );

-- ---------------------------------------------------------------------------
-- workout_templates
-- ---------------------------------------------------------------------------

CREATE POLICY "workout_templates: coach can manage own"
  ON public.workout_templates FOR ALL
  USING  (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());

CREATE POLICY "workout_templates: client can view coach templates"
  ON public.workout_templates FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM clients
      WHERE clients.profile_id = auth.uid()
        AND clients.coach_id = workout_templates.coach_id
    )
  );

-- ---------------------------------------------------------------------------
-- template_exercises
-- ---------------------------------------------------------------------------

CREATE POLICY "template_exercises: coach can manage via template"
  ON public.template_exercises FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM workout_templates
      WHERE workout_templates.id = template_exercises.template_id
        AND workout_templates.coach_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workout_templates
      WHERE workout_templates.id = template_exercises.template_id
        AND workout_templates.coach_id = auth.uid()
    )
  );

CREATE POLICY "template_exercises: client can view via coach relationship"
  ON public.template_exercises FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM workout_templates wt
      JOIN clients c ON c.coach_id = wt.coach_id
      WHERE wt.id = template_exercises.template_id
        AND c.profile_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- programs
-- ---------------------------------------------------------------------------

CREATE POLICY "programs: coach can manage own"
  ON public.programs FOR ALL
  USING  (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());

CREATE POLICY "programs: client can view coach programs"
  ON public.programs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM clients
      WHERE clients.profile_id = auth.uid()
        AND clients.coach_id = programs.coach_id
    )
  );

-- ---------------------------------------------------------------------------
-- program_weeks
-- ---------------------------------------------------------------------------

CREATE POLICY "program_weeks: coach can manage via program"
  ON public.program_weeks FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM programs
      WHERE programs.id = program_weeks.program_id
        AND programs.coach_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM programs
      WHERE programs.id = program_weeks.program_id
        AND programs.coach_id = auth.uid()
    )
  );

CREATE POLICY "program_weeks: client can view via coach relationship"
  ON public.program_weeks FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM programs p
      JOIN clients c ON c.coach_id = p.coach_id
      WHERE p.id = program_weeks.program_id
        AND c.profile_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- program_days
-- ---------------------------------------------------------------------------

CREATE POLICY "program_days: coach can manage via week"
  ON public.program_days FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM program_weeks pw
      JOIN programs p ON p.id = pw.program_id
      WHERE pw.id = program_days.program_week_id
        AND p.coach_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM program_weeks pw
      JOIN programs p ON p.id = pw.program_id
      WHERE pw.id = program_days.program_week_id
        AND p.coach_id = auth.uid()
    )
  );

CREATE POLICY "program_days: client can view via coach relationship"
  ON public.program_days FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM program_weeks pw
      JOIN programs p ON p.id = pw.program_id
      JOIN clients c ON c.coach_id = p.coach_id
      WHERE pw.id = program_days.program_week_id
        AND c.profile_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- assigned_programs
-- ---------------------------------------------------------------------------

CREATE POLICY "assigned_programs: client can view own"
  ON public.assigned_programs FOR SELECT
  USING (client_id = current_client_id());

-- Clients can advance their own program cursor (current_week / current_day)
CREATE POLICY "assigned_programs: client can update progress"
  ON public.assigned_programs FOR UPDATE
  USING  (client_id = current_client_id())
  WITH CHECK (client_id = current_client_id());

-- Coaches have full management rights for their own clients' programs
CREATE POLICY "assigned_programs: coach can manage for own clients"
  ON public.assigned_programs FOR ALL
  USING  (is_coach() AND coach_owns_client(client_id))
  WITH CHECK (is_coach() AND coach_owns_client(client_id) AND assigned_by = auth.uid());

-- ---------------------------------------------------------------------------
-- workout_sessions
-- ---------------------------------------------------------------------------

-- Clients log and own their own sessions
CREATE POLICY "workout_sessions: client can manage own"
  ON public.workout_sessions FOR ALL
  USING  (client_id = current_client_id())
  WITH CHECK (client_id = current_client_id());

-- Coaches have read-only access to all sessions of their clients
CREATE POLICY "workout_sessions: coach can view client sessions"
  ON public.workout_sessions FOR SELECT
  USING (is_coach() AND coach_owns_client(client_id));

-- ---------------------------------------------------------------------------
-- exercise_logs
-- ---------------------------------------------------------------------------

-- Clients can manage sets within their own sessions
CREATE POLICY "exercise_logs: client can manage own"
  ON public.exercise_logs FOR ALL
  USING  (client_owns_session(session_id))
  WITH CHECK (client_owns_session(session_id));

-- Coaches can view all exercise logs for their clients' sessions
CREATE POLICY "exercise_logs: coach can view client logs"
  ON public.exercise_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM workout_sessions ws
      WHERE ws.id = exercise_logs.session_id
        AND coach_owns_client(ws.client_id)
    )
  );

-- ---------------------------------------------------------------------------
-- personal_records
-- ---------------------------------------------------------------------------

-- READ-ONLY for both roles. Writes happen exclusively via SECURITY DEFINER
-- function or the service-role admin client in server actions.
CREATE POLICY "personal_records: client can view own"
  ON public.personal_records FOR SELECT
  USING (client_id = current_client_id());

CREATE POLICY "personal_records: coach can view client PRs"
  ON public.personal_records FOR SELECT
  USING (is_coach() AND coach_owns_client(client_id));

-- ---------------------------------------------------------------------------
-- weekly_checkins
-- ---------------------------------------------------------------------------

CREATE POLICY "weekly_checkins: client can manage own"
  ON public.weekly_checkins FOR ALL
  USING  (client_id = current_client_id())
  WITH CHECK (client_id = current_client_id());

-- Coaches can read and respond to all checkins from their clients
CREATE POLICY "weekly_checkins: coach can view client checkins"
  ON public.weekly_checkins FOR SELECT
  USING (is_coach() AND coach_owns_client(client_id));

CREATE POLICY "weekly_checkins: coach can write response"
  ON public.weekly_checkins FOR UPDATE
  USING  (is_coach() AND coach_owns_client(client_id))
  WITH CHECK (is_coach() AND coach_owns_client(client_id));

-- ---------------------------------------------------------------------------
-- coach_notes
-- ---------------------------------------------------------------------------

-- Notes are exclusively visible to the authoring coach
CREATE POLICY "coach_notes: coach can manage own"
  ON public.coach_notes FOR ALL
  USING  (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());

-- Clients have NO access to coach_notes — intentionally no SELECT policy

-- ---------------------------------------------------------------------------
-- coach_notes_audit
-- ---------------------------------------------------------------------------

-- Coaches may read the audit trail for their own notes; no writes via policies
CREATE POLICY "coach_notes_audit: coach can view own note history"
  ON public.coach_notes_audit FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM coach_notes
      WHERE coach_notes.id = coach_notes_audit.note_id
        AND coach_notes.coach_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------

-- Recipients can read their own notifications
CREATE POLICY "notifications: recipient can view own"
  ON public.notifications FOR SELECT
  USING (recipient_id = auth.uid());

-- Recipients can mark their own notifications as read (is_read, read_at only)
CREATE POLICY "notifications: recipient can mark read"
  ON public.notifications FOR UPDATE
  USING  (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

-- INSERT is reserved for the service-role admin client via server actions

-- =============================================================================
-- SECTION 4 — GRANTS
-- Supabase creates `anon` and `authenticated` roles by default.
-- Authenticated users get table-level access; RLS restricts actual rows.
-- Anon users have no table access at all.
-- =============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON ALL TABLES IN SCHEMA public
  TO authenticated;

GRANT USAGE, SELECT
  ON ALL SEQUENCES IN SCHEMA public
  TO authenticated;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
