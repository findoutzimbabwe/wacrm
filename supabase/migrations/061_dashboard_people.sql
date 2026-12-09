-- ============================================================
-- 061: Dashboard — how many people messaged
-- ============================================================
-- Idempotent. Counts distinct contacts who sent at least one message
-- in the selected period (total, new vs returning, and per day/hour),
-- for the Message volume card. Same period/time-zone rules as
-- dashboard_overview (059).
-- ============================================================

CREATE OR REPLACE FUNCTION public.dashboard_people(
  p_days INTEGER,
  p_tz TEXT DEFAULT 'UTC'
) RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account UUID;
  v_tz TEXT := 'UTC';
  v_now TIMESTAMPTZ := now();
  v_start TIMESTAMPTZ;
  v_unit TEXT;
  v_result JSONB;
BEGIN
  SELECT p.account_id INTO v_account FROM profiles p WHERE p.user_id = auth.uid();
  IF v_account IS NULL THEN
    RAISE EXCEPTION 'caller is not a member of an account' USING ERRCODE = '42501';
  END IF;
  IF p_days IS NULL OR p_days NOT IN (1, 7, 30, 90) THEN
    RAISE EXCEPTION 'p_days must be one of 1, 7, 30, 90' USING ERRCODE = '22023';
  END IF;
  IF p_tz IS NOT NULL THEN
    BEGIN
      PERFORM v_now AT TIME ZONE p_tz;
      v_tz := p_tz;
    EXCEPTION WHEN invalid_parameter_value THEN
      v_tz := 'UTC';
    END;
  END IF;

  v_start := (date_trunc('day', v_now AT TIME ZONE v_tz) - make_interval(days => p_days - 1)) AT TIME ZONE v_tz;
  v_unit := CASE WHEN p_days = 1 THEN 'hour' ELSE 'day' END;

  WITH inbound AS (
    SELECT c.contact_id, m.created_at
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE c.account_id = v_account
      AND m.sender_type = 'customer'
      AND m.created_at >= v_start
      AND c.contact_id IS NOT NULL
  ),
  people AS (
    SELECT DISTINCT contact_id FROM inbound
  ),
  first_ever AS (
    -- A person is "new" when their first-ever message falls in the period.
    SELECT p.contact_id
    FROM people p
    WHERE NOT EXISTS (
      SELECT 1
      FROM messages m2
      JOIN conversations c2 ON c2.id = m2.conversation_id
      WHERE c2.account_id = v_account
        AND c2.contact_id = p.contact_id
        AND m2.sender_type = 'customer'
        AND m2.created_at < v_start
    )
  ),
  per_bucket AS (
    SELECT to_char(date_trunc(v_unit, created_at AT TIME ZONE v_tz), 'YYYY-MM-DD"T"HH24:MI') AS t,
           count(DISTINCT contact_id) AS n
    FROM inbound
    GROUP BY 1
  ),
  per_hour AS (
    SELECT extract(hour FROM created_at AT TIME ZONE v_tz)::int AS hour,
           count(DISTINCT contact_id) AS n
    FROM inbound
    GROUP BY 1
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM people),
    'new', (SELECT count(*) FROM first_ever),
    'byBucket', COALESCE((SELECT jsonb_object_agg(t, n) FROM per_bucket), '{}'::jsonb),
    'byHour', COALESCE((SELECT jsonb_object_agg(hour::text, n) FROM per_hour), '{}'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

ALTER FUNCTION public.dashboard_people(INTEGER, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.dashboard_people(INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_people(INTEGER, TEXT) TO authenticated;
