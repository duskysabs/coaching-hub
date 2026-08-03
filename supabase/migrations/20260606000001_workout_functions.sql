-- =============================================================================
-- COACHING HUB — Workout & PR Functions
-- Migration : 20260606000001_workout_functions
-- Depends on: 20260606000001_initial_schema (profiles, clients, exercises,
--             workout_sessions, exercise_logs, personal_records, notifications)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- FUNCTION: upsert_personal_record
-- Called server-side (via admin client) after a workout session is saved.
-- Performs an atomic upsert: if the incoming value beats the stored record,
-- it overwrites it, saving the previous best, and marks the source log row.
-- Returns TRUE when a new PR was set so the caller can fan out notifications.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION upsert_personal_record(
  p_client_id       UUID,
  p_exercise_id     UUID,
  p_exercise_log_id UUID,
  p_record_type     TEXT,
  p_value           NUMERIC
)
RETURNS BOOLEAN   -- TRUE = new PR, FALSE = value did not beat the stored record
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_value NUMERIC;
  v_is_new_pr      BOOLEAN := FALSE;
BEGIN
  -- Read current best under an advisory lock to prevent concurrent PR races
  PERFORM pg_advisory_xact_lock(hashtext(p_client_id::text || p_exercise_id::text || p_record_type));

  SELECT value
    INTO v_existing_value
    FROM personal_records
   WHERE client_id   = p_client_id
     AND exercise_id = p_exercise_id
     AND record_type = p_record_type;

  IF v_existing_value IS NULL OR p_value > v_existing_value THEN

    INSERT INTO personal_records (
      client_id, exercise_id, exercise_log_id,
      record_type, value, previous_value, achieved_at
    )
    VALUES (
      p_client_id, p_exercise_id, p_exercise_log_id,
      p_record_type, p_value, v_existing_value, NOW()
    )
    ON CONFLICT (client_id, exercise_id, record_type)
    DO UPDATE SET
      exercise_log_id = EXCLUDED.exercise_log_id,
      previous_value  = personal_records.value,
      value           = EXCLUDED.value,
      achieved_at     = EXCLUDED.achieved_at;

    -- Flag the source log row so history views can render the PR badge
    UPDATE exercise_logs
       SET is_pr = TRUE
     WHERE id = p_exercise_log_id;

    v_is_new_pr := TRUE;
  END IF;

  RETURN v_is_new_pr;
END;
$$;

-- ---------------------------------------------------------------------------
-- FUNCTION: get_last_exercise_session
-- Returns all sets from the most-recent COMPLETED session in which the
-- current authenticated user logged this exercise.
-- Designed for the "Last session" reference labels in the workout logger.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_last_exercise_session(p_exercise_id UUID)
RETURNS TABLE (
  set_number          INT,
  set_type            TEXT,
  weight_kg           NUMERIC,
  reps                INT,
  rpe                 NUMERIC,
  is_pr               BOOLEAN,
  session_id          UUID,
  session_name        TEXT,
  session_started_at  TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH client_rec AS (
    SELECT id FROM clients WHERE profile_id = auth.uid()
  ),
  last_session AS (
    SELECT ws.id
      FROM workout_sessions ws
      JOIN exercise_logs   el ON el.session_id  = ws.id
      JOIN client_rec      cr ON cr.id          = ws.client_id
     WHERE el.exercise_id    = p_exercise_id
       AND ws.completed_at  IS NOT NULL
     ORDER BY ws.started_at DESC
     LIMIT 1
  )
  SELECT
    el.set_number,
    el.set_type,
    el.weight_kg,
    el.reps,
    el.rpe,
    el.is_pr,
    ws.id          AS session_id,
    ws.name        AS session_name,
    ws.started_at  AS session_started_at
  FROM exercise_logs   el
  JOIN workout_sessions ws         ON ws.id = el.session_id
  JOIN last_session     ls         ON ls.id = ws.id
  WHERE el.exercise_id = p_exercise_id
  ORDER BY el.set_number ASC;
$$;

-- RLS: authenticated users can call their own last-session function.
-- The SECURITY DEFINER + internal auth.uid() check makes the function
-- safe to expose to the authenticated role.
GRANT EXECUTE ON FUNCTION get_last_exercise_session(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION upsert_personal_record(UUID, UUID, UUID, TEXT, NUMERIC) TO authenticated;

-- ---------------------------------------------------------------------------
-- FUNCTION: calculate_and_update_session_volume
-- Sums weight_kg * reps across all exercise_logs for a session and writes
-- the result back to workout_sessions.total_volume_kg.
-- Called server-side after all logs have been inserted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION calculate_and_update_session_volume(p_session_id UUID)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total NUMERIC;
BEGIN
  SELECT COALESCE(SUM(weight_kg * reps), 0)
    INTO v_total
    FROM exercise_logs
   WHERE session_id = p_session_id
     AND weight_kg IS NOT NULL
     AND reps       IS NOT NULL;

  UPDATE workout_sessions
     SET total_volume_kg = ROUND(v_total, 2)
   WHERE id = p_session_id;

  RETURN v_total;
END;
$$;

GRANT EXECUTE ON FUNCTION calculate_and_update_session_volume(UUID) TO authenticated;
