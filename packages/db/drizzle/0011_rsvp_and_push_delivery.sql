ALTER TABLE public.notifications ADD COLUMN push_skipped_at timestamptz;

CREATE OR REPLACE FUNCTION public.cancel_event_rsvp(
  p_event_id uuid,
  p_user_id uuid,
  p_building_id uuid
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  current_status rsvp_status;
  promoted_user uuid;
  event_state event_status;
  event_starts timestamptz;
BEGIN
  IF p_user_id IS DISTINCT FROM NULLIF(current_setting('app.user_id', true), '')::uuid
    OR p_building_id IS DISTINCT FROM NULLIF(current_setting('app.building_id', true), '')::uuid THEN
    RAISE EXCEPTION 'USER_CONTEXT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;
  -- The same lock is taken by RSVP and lifecycle writes.
  SELECT status, starts_at INTO event_state, event_starts
    FROM events WHERE id = p_event_id AND building_id = p_building_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT r.status INTO current_status
    FROM event_rsvps r
    WHERE r.event_id = p_event_id AND r.user_id = p_user_id
      AND r.building_id = p_building_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE event_rsvps
    SET status = 'cancelled', updated_at = now()
    WHERE event_id = p_event_id AND user_id = p_user_id
      AND building_id = p_building_id AND status <> 'cancelled';
  IF current_status <> 'going'
     OR event_state <> 'published'
     OR event_starts <= now() THEN
    RETURN false;
  END IF;
  SELECT user_id INTO promoted_user
    FROM event_rsvps
    WHERE event_id = p_event_id AND building_id = p_building_id
      AND status = 'waitlisted'
    ORDER BY created_at ASC, id ASC
    FOR UPDATE
    LIMIT 1;
  IF promoted_user IS NULL THEN
    RETURN false;
  END IF;
  UPDATE event_rsvps
    SET status = 'going', updated_at = now()
    WHERE event_id = p_event_id AND building_id = p_building_id
      AND user_id = promoted_user AND status = 'waitlisted';
  INSERT INTO notifications (
    id, building_id, user_id, event_id, type, title, body, dedupe_key
  ) VALUES (
    gen_random_uuid(), p_building_id, promoted_user, p_event_id, 'waitlist',
    'A spot opened up', 'A place is now available at a neighborhood gathering you joined the waitlist for.',
    'waitlist-promotion:' || p_event_id::text || ':' || promoted_user::text
  ) ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN true;
END;
$$;

