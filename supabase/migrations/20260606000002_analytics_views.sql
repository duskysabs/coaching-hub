-- =============================================================================
-- COACHING HUB — Analytics & Attention Flags
-- Migration : 20260606000002_analytics_views
-- Depends on: 20260606000000_initial_schema
-- =============================================================================

-- ---------------------------------------------------------------------------
-- FUNCTION: get_attention_flags_for_coach
--
-- Returns one row per active client for the authenticated coach.
-- Each row contains five boolean alert flags, their source metric values,
-- and a total_flags count used for priority sorting.
--
-- Evaluation rules:
--   flag_no_weight       — no weight_kg entry in daily_metrics for ≥5 days
--   flag_no_workout      — no completed workout_session for ≥7 days
--   flag_missed_checkin  — no weekly_checkin for the previous completed week
--                          (previous week = Monday before this week)
--   flag_low_sleep       — avg(sleep_hours) over last 7 logged days < 6 h
--   flag_low_compliance  — clients.compliance_score < 70
--
-- Notes:
--   • New clients who have never logged any data are flagged for no_weight,
--     no_workout, and missed_checkin by default (NULL treated as "never").
--   • flag_low_sleep is only set when sleep data exists for the period;
--     clients with no sleep logs are not flagged for this condition.
--   • Called exclusively from server actions; requires an authenticated
--     coach session via auth.uid().
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_attention_flags_for_coach()
RETURNS TABLE (
  client_id             UUID,
  profile_id            UUID,
  full_name             TEXT,
  avatar_url            TEXT,
  email                 TEXT,
  compliance_score      NUMERIC,
  flag_no_weight        BOOLEAN,
  flag_no_workout       BOOLEAN,
  flag_missed_checkin   BOOLEAN,
  flag_low_sleep        BOOLEAN,
  flag_low_compliance   BOOLEAN,
  total_flags           INT,
  last_weight_date      DATE,
  last_workout_at       TIMESTAMPTZ,
  last_checkin_week     DATE,
  avg_sleep_7d          NUMERIC,
  days_since_weight     INT,
  days_since_workout    INT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH

  -- ── Scope to authenticated coach's active clients ────────────────────────
  coach_clients AS (
    SELECT c.id, c.profile_id, c.compliance_score
    FROM   clients c
    WHERE  c.coach_id = auth.uid()
      AND  c.status   = 'active'
  ),

  -- ── Most recent weight-bearing metric row per client ─────────────────────
  last_weight AS (
    SELECT  client_id,
            MAX(date)                           AS last_date
    FROM    daily_metrics
    WHERE   weight_kg  IS NOT NULL
      AND   client_id  IN (SELECT id FROM coach_clients)
    GROUP BY client_id
  ),

  -- ── Most recently completed workout session per client ───────────────────
  last_workout AS (
    SELECT  client_id,
            MAX(completed_at)                   AS last_at
    FROM    workout_sessions
    WHERE   completed_at IS NOT NULL
      AND   client_id    IN (SELECT id FROM coach_clients)
    GROUP BY client_id
  ),

  -- ── Most recent check-in submission per client ───────────────────────────
  last_checkin AS (
    SELECT  client_id,
            MAX(week_start_date)                AS last_week
    FROM    weekly_checkins
    WHERE   client_id IN (SELECT id FROM coach_clients)
    GROUP BY client_id
  ),

  -- ── Rolling 7-day sleep average per client ───────────────────────────────
  recent_sleep AS (
    SELECT  client_id,
            ROUND(AVG(sleep_hours)::NUMERIC, 1) AS avg_sleep
    FROM    daily_metrics
    WHERE   sleep_hours IS NOT NULL
      AND   date        >= CURRENT_DATE - INTERVAL '7 days'
      AND   client_id   IN (SELECT id FROM coach_clients)
    GROUP BY client_id
  ),

  -- ── Previous completed week's Monday ─────────────────────────────────────
  -- A check-in is considered "missed" only for weeks that have fully ended.
  -- This prevents flagging clients who haven't yet had a chance to submit
  -- the current week's check-in.
  prev_week AS (
    SELECT (DATE_TRUNC('week', CURRENT_DATE) - INTERVAL '7 days')::DATE AS starts_on
  )

  SELECT
    cc.id                                           AS client_id,
    cc.profile_id,
    p.full_name,
    p.avatar_url,
    p.email,
    cc.compliance_score,

    -- ── flag_no_weight ────────────────────────────────────────────────────
    CASE
      WHEN lw.last_date IS NULL                             THEN TRUE
      WHEN CURRENT_DATE - lw.last_date >= 5                 THEN TRUE
      ELSE FALSE
    END                                                     AS flag_no_weight,

    -- ── flag_no_workout ───────────────────────────────────────────────────
    CASE
      WHEN lwo.last_at IS NULL                              THEN TRUE
      WHEN CURRENT_DATE - lwo.last_at::DATE >= 7            THEN TRUE
      ELSE FALSE
    END                                                     AS flag_no_workout,

    -- ── flag_missed_checkin ───────────────────────────────────────────────
    CASE
      WHEN lc.last_week IS NULL                             THEN TRUE
      WHEN lc.last_week < pw.starts_on                      THEN TRUE
      ELSE FALSE
    END                                                     AS flag_missed_checkin,

    -- ── flag_low_sleep ────────────────────────────────────────────────────
    -- Only flagged when the client actually has sleep data for the window.
    -- A client who never logs sleep is not penalised.
    CASE
      WHEN rs.avg_sleep IS NOT NULL AND rs.avg_sleep < 6    THEN TRUE
      ELSE FALSE
    END                                                     AS flag_low_sleep,

    -- ── flag_low_compliance ───────────────────────────────────────────────
    (cc.compliance_score < 70)                              AS flag_low_compliance,

    -- ── total_flags (used for ORDER BY / badge count) ─────────────────────
    (
      CASE WHEN lw.last_date IS NULL OR CURRENT_DATE - lw.last_date >= 5
           THEN 1 ELSE 0 END
      +
      CASE WHEN lwo.last_at IS NULL OR CURRENT_DATE - lwo.last_at::DATE >= 7
           THEN 1 ELSE 0 END
      +
      CASE WHEN lc.last_week IS NULL OR lc.last_week < pw.starts_on
           THEN 1 ELSE 0 END
      +
      CASE WHEN rs.avg_sleep IS NOT NULL AND rs.avg_sleep < 6
           THEN 1 ELSE 0 END
      +
      CASE WHEN cc.compliance_score < 70 THEN 1 ELSE 0 END
    )::INT                                                  AS total_flags,

    -- ── Raw reference values (displayed in the dashboard table) ──────────
    lw.last_date                                            AS last_weight_date,
    lwo.last_at                                             AS last_workout_at,
    lc.last_week                                            AS last_checkin_week,
    rs.avg_sleep                                            AS avg_sleep_7d,

    -- ── Convenience "days since" columns (NULL = never) ──────────────────
    CASE WHEN lw.last_date IS NOT NULL
         THEN (CURRENT_DATE - lw.last_date)::INT
    END                                                     AS days_since_weight,
    CASE WHEN lwo.last_at IS NOT NULL
         THEN (CURRENT_DATE - lwo.last_at::DATE)::INT
    END                                                     AS days_since_workout

  FROM        coach_clients cc
  JOIN        profiles       p   ON p.id          = cc.profile_id
  LEFT JOIN   last_weight    lw  ON lw.client_id  = cc.id
  LEFT JOIN   last_workout   lwo ON lwo.client_id = cc.id
  LEFT JOIN   last_checkin   lc  ON lc.client_id  = cc.id
  LEFT JOIN   recent_sleep   rs  ON rs.client_id  = cc.id
  CROSS JOIN  prev_week      pw

  ORDER BY total_flags DESC, p.full_name ASC;
$$;

GRANT EXECUTE ON FUNCTION get_attention_flags_for_coach() TO authenticated;

-- ---------------------------------------------------------------------------
-- FUNCTION: get_coach_dashboard_stats
--
-- Single-row aggregate for the four stat cards at the top of the dashboard.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_coach_dashboard_stats()
RETURNS TABLE (
  total_active_clients    BIGINT,
  clients_need_attention  BIGINT,
  pending_checkins        BIGINT,
  active_programs         BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    -- Total active clients
    (SELECT COUNT(*) FROM clients
     WHERE coach_id = auth.uid() AND status = 'active')
    AS total_active_clients,

    -- Clients with ≥1 attention flag (reuses the main function)
    (SELECT COUNT(*) FROM get_attention_flags_for_coach()
     WHERE total_flags > 0)
    AS clients_need_attention,

    -- Pending check-ins from this coach's clients awaiting review
    (SELECT COUNT(wc.id)
     FROM   weekly_checkins wc
     JOIN   clients c ON c.id = wc.client_id
     WHERE  c.coach_id = auth.uid()
       AND  wc.status  = 'pending'
       AND  wc.week_start_date >= (DATE_TRUNC('week', CURRENT_DATE) - INTERVAL '14 days')::DATE
    ) AS pending_checkins,

    -- Assigned programs that are currently active
    (SELECT COUNT(ap.id)
     FROM   assigned_programs ap
     JOIN   clients c ON c.id = ap.client_id
     WHERE  c.coach_id = auth.uid()
       AND  ap.status  = 'active'
    ) AS active_programs;
$$;

GRANT EXECUTE ON FUNCTION get_coach_dashboard_stats() TO authenticated;
