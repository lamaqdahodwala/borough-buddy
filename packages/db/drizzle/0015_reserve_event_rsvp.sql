CREATE FUNCTION public.reserve_event_rsvp(
  p_event_id uuid,
  p_rsvp_id uuid
) RETURNS public.rsvp_status
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  actor uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  building uuid := NULLIF(current_setting('app.building_id', true), '')::uuid;
  event_row events%ROWTYPE;
  next_status rsvp_status;
  reserved_at timestamptz;
BEGIN
  SELECT * INTO event_row FROM events
    WHERE id = p_event_id AND building_id = building AND status = 'published'
      AND public.can_read_event_invitation(id, building_id, status)
    FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM memberships m JOIN resident_profiles p USING (building_id, user_id)
    WHERE m.building_id = building AND m.user_id = actor AND m.active
      AND p.adult_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'RSVP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  reserved_at := clock_timestamp();
  IF event_row.starts_at <= reserved_at + interval '48 hours' THEN
    RAISE EXCEPTION 'RSVP_CLOSED' USING ERRCODE = 'P0001';
  END IF;
  SELECT status INTO next_status FROM event_rsvps
    WHERE building_id = building AND event_id = p_event_id AND user_id = actor;
  IF next_status IN ('going', 'waitlisted') THEN
    RETURN next_status;
  END IF;

  SELECT CASE WHEN count(*) < event_row.capacity THEN 'going' ELSE 'waitlisted' END::rsvp_status
    INTO next_status FROM event_rsvps
    WHERE building_id = building AND event_id = p_event_id AND status = 'going';
  INSERT INTO event_rsvps (id, building_id, event_id, user_id, status, created_at, updated_at)
    VALUES (p_rsvp_id, building, p_event_id, actor, next_status, reserved_at, reserved_at)
  ON CONFLICT (event_id, user_id) DO UPDATE
    SET status = excluded.status, created_at = excluded.created_at, updated_at = excluded.updated_at;
  RETURN next_status;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_event_rsvp(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_event_rsvp(uuid, uuid) TO borough_api;
