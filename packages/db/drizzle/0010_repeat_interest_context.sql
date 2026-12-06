ALTER FUNCTION public.get_agent_context(uuid)
  RENAME TO get_agent_context_without_repeat_interests;

CREATE OR REPLACE FUNCTION public.get_agent_context(p_building_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT base.context || jsonb_build_object(
    'repeatInterests', coalesce(repeat_candidates.interests, '[]'::jsonb)
  )
  FROM (
    SELECT public.get_agent_context_without_repeat_interests(p_building_id) AS context
  ) AS base
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(DISTINCT activity_tag) AS interests
    FROM events completed
    JOIN building_settings settings ON settings.building_id = completed.building_id
    CROSS JOIN LATERAL unnest(completed.activity_tags) AS activity_tag
    WHERE completed.building_id = p_building_id
      AND completed.status = 'completed'
      AND completed.ends_at >= now() - interval '30 days'
      AND (
        SELECT count(*)
        FROM event_feedback feedback
        WHERE feedback.building_id = completed.building_id
          AND feedback.event_id = completed.id
          AND feedback.would_meet_again = true
      ) >= settings.min_group_size
      AND NOT EXISTS (
        SELECT 1
        FROM events follow_up
        WHERE follow_up.follow_up_event_id = completed.id
          AND follow_up.status <> 'cancelled'
      )
  ) AS repeat_candidates ON true;
$$;

REVOKE ALL ON FUNCTION public.get_agent_context(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_agent_context_without_repeat_interests(uuid)
  FROM PUBLIC, borough_agent;
GRANT EXECUTE ON FUNCTION public.get_agent_context(uuid) TO borough_agent;
