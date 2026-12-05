CREATE OR REPLACE FUNCTION public.prepare_agent_event(p_event jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id uuid;
  event_row events%ROWTYPE;
  follow_up_id uuid;
  invitation_count integer;
  active_limit integer;
  active_count integer;
BEGIN
  v_event_id := public.publish_agent_event(p_event);
  UPDATE events
  SET status = 'draft', published_at = NULL
  WHERE id = v_event_id
  RETURNING * INTO event_row;

  IF event_row.capacity > 6 OR event_row.capacity < event_row.min_participants THEN
    RAISE EXCEPTION 'POLICY_REJECTED' USING ERRCODE = 'P0001';
  END IF;

  SELECT s.max_active_events INTO active_limit
  FROM building_settings s WHERE s.building_id = event_row.building_id;
  SELECT count(*)::integer INTO active_count
  FROM events e
  WHERE e.building_id = event_row.building_id
    AND e.id <> v_event_id
    AND (
      e.status = 'published'
      OR (e.status = 'draft' AND EXISTS (
        SELECT 1 FROM event_invites i WHERE i.event_id = e.id
      ))
    );
  IF active_count >= active_limit THEN
    RAISE EXCEPTION 'POLICY_REJECTED' USING ERRCODE = 'P0001';
  END IF;

  SELECT previous.id INTO follow_up_id
  FROM events previous
  WHERE previous.building_id = event_row.building_id
    AND previous.status = 'completed'
    AND previous.category = event_row.category
    AND previous.ends_at < event_row.starts_at
    AND previous.ends_at >= event_row.starts_at - interval '30 days'
    AND (
      SELECT count(*) FROM event_feedback f
      WHERE f.event_id = previous.id AND f.would_meet_again = true
    ) >= event_row.min_participants
  ORDER BY previous.ends_at DESC
  LIMIT 1;

  UPDATE events SET follow_up_event_id = follow_up_id WHERE id = v_event_id;

  INSERT INTO event_invites (
    id, building_id, event_id, user_id, status, expires_at
  )
  SELECT gen_random_uuid(), event_row.building_id, v_event_id, candidates.user_id,
    'pending', event_row.starts_at - interval '48 hours'
  FROM (
    SELECT rp.user_id,
      EXISTS (
        SELECT 1 FROM event_feedback f
        WHERE f.event_id = follow_up_id
          AND f.user_id = rp.user_id
          AND f.would_meet_again = true
      ) AS wants_to_repeat
    FROM resident_profiles rp
    JOIN memberships m ON m.building_id = rp.building_id
      AND m.user_id = rp.user_id AND m.active = true
    WHERE rp.building_id = event_row.building_id
      AND rp.opted_in_to_planning = true
      AND rp.max_group_size >= event_row.min_participants
      AND EXISTS (
        SELECT 1 FROM resident_interests ri
        WHERE ri.building_id = rp.building_id AND ri.user_id = rp.user_id
          AND ri.interest = ANY(event_row.activity_tags)
      )
      AND EXISTS (
        SELECT 1 FROM availability_windows aw
        WHERE aw.building_id = rp.building_id AND aw.user_id = rp.user_id
          AND aw.weekday = extract(dow FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
          AND aw.start_minute <= (
            extract(hour FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer * 60
            + extract(minute FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
          )
          AND aw.end_minute >= (
            extract(hour FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer * 60
            + extract(minute FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer
          )
      )
      AND (
        CASE
          WHEN event_row.amenity_id IS NOT NULL THEN EXISTS (
            SELECT 1 FROM amenities a
            WHERE a.id = event_row.amenity_id
              AND rp.accessibility_needs <@ a.accessibility
          )
          WHEN event_row.facility_id IS NOT NULL THEN EXISTS (
            SELECT 1 FROM facilities f
            WHERE f.id = event_row.facility_id
              AND rp.accessibility_needs <@ f.accessibility
          )
          ELSE false
        END
      )
    ORDER BY wants_to_repeat DESC, md5(v_event_id::text || rp.user_id::text)
    LIMIT event_row.capacity
  ) AS candidates;

  GET DIAGNOSTICS invitation_count = ROW_COUNT;
  IF invitation_count < event_row.min_participants THEN
    RAISE EXCEPTION 'INSUFFICIENT_INVITEES' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO notifications (
    id, building_id, user_id, event_id, type, title, body, dedupe_key
  )
  SELECT gen_random_uuid(), i.building_id, i.user_id, i.event_id,
    CASE WHEN i.user_id IN (
      SELECT f.user_id FROM event_feedback f
      WHERE f.event_id = follow_up_id AND f.would_meet_again = true
    ) THEN 'recurring'::notification_type ELSE 'invitation'::notification_type END,
    CASE WHEN follow_up_id IS NOT NULL AND i.user_id IN (
      SELECT f.user_id FROM event_feedback f
      WHERE f.event_id = follow_up_id AND f.would_meet_again = true
    ) THEN 'Your group wants to meet again' ELSE 'You’re invited to a neighborhood meetup' END,
    CASE WHEN follow_up_id IS NOT NULL AND i.user_id IN (
      SELECT f.user_id FROM event_feedback f
      WHERE f.event_id = follow_up_id AND f.would_meet_again = true
    ) THEN 'You asked to meet this group again. Review the new plan and accept if this date works for you.'
    ELSE 'A few neighbors with shared interests are planning to meet. Review the details and accept if you can make it.' END,
    'invitation:' || i.event_id::text || ':' || i.user_id::text
  FROM event_invites i WHERE i.event_id = v_event_id
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO audit_log (
    id, building_id, actor_type, action, subject_type, subject_id, metadata
  ) VALUES (
    gen_random_uuid(), event_row.building_id, 'agent', 'event.invites_sent',
    'event', v_event_id,
    jsonb_build_object('inviteCount', invitation_count, 'followUp', follow_up_id IS NOT NULL)
  );
  RETURN v_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_event_invite(
  p_event_id uuid,
  p_response text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  building uuid := NULLIF(current_setting('app.building_id', true), '')::uuid;
  event_row events%ROWTYPE;
  invite_row event_invites%ROWTYPE;
  accepted_count integer;
  going_count integer;
  confirmed boolean := false;
  rsvp_value text := NULL;
BEGIN
  IF actor IS NULL OR building IS NULL OR p_response NOT IN ('accepted', 'declined') THEN
    RAISE EXCEPTION 'INVALID_INVITE_RESPONSE' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO event_row FROM events
    WHERE id = p_event_id AND building_id = building FOR UPDATE;
  IF NOT FOUND OR event_row.status NOT IN ('draft', 'published') THEN
    RAISE EXCEPTION 'INVITATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO invite_row FROM event_invites
    WHERE event_id = p_event_id AND building_id = building AND user_id = actor
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF invite_row.status = 'pending' AND invite_row.expires_at <= now() THEN
    UPDATE event_invites SET status = 'expired'
      WHERE id = invite_row.id;
    RETURN jsonb_build_object(
      'status', 'expired', 'eventStatus', event_row.status,
      'confirmed', false, 'rsvpStatus', NULL
    );
  END IF;
  IF invite_row.status IN ('declined', 'withdrawn', 'expired')
    OR (invite_row.status = 'accepted' AND p_response = 'declined') THEN
    RAISE EXCEPTION 'INVITATION_CLOSED' USING ERRCODE = 'P0001';
  END IF;
  IF invite_row.status = 'pending' THEN
    UPDATE event_invites SET status = p_response::event_invite_status,
      responded_at = now()
    WHERE id = invite_row.id;
  END IF;

  IF p_response = 'accepted' AND event_row.status = 'draft' THEN
    SELECT count(*)::integer INTO accepted_count FROM event_invites
      WHERE event_id = p_event_id AND status = 'accepted';
    IF accepted_count >= event_row.min_participants THEN
      UPDATE events SET status = 'published', published_at = now(), updated_at = now()
        WHERE id = p_event_id AND status = 'draft';
      INSERT INTO event_rsvps (id, building_id, event_id, user_id, status)
      SELECT gen_random_uuid(), building, p_event_id, i.user_id, 'going'
      FROM event_invites i
      WHERE i.event_id = p_event_id AND i.status = 'accepted'
      ON CONFLICT (event_id, user_id) DO UPDATE
        SET status = 'going', updated_at = now();
      INSERT INTO notifications (
        id, building_id, user_id, event_id, type, title, body, dedupe_key
      )
      SELECT gen_random_uuid(), building, i.user_id, p_event_id, 'published',
        'Your meetup is confirmed',
        'Enough neighbors accepted. Your gathering is on; open the event for the meeting details.',
        'confirmed:' || p_event_id::text || ':' || i.user_id::text
      FROM event_invites i WHERE i.event_id = p_event_id AND i.status = 'accepted'
      ON CONFLICT (dedupe_key) DO NOTHING;
      INSERT INTO audit_log (
        id, building_id, actor_type, actor_id, action, subject_type, subject_id, metadata
      ) VALUES (
        gen_random_uuid(), building, 'resident', actor, 'event.confirmed',
        'event', p_event_id, jsonb_build_object('acceptedCount', accepted_count)
      );
      event_row.status := 'published';
      confirmed := true;
      rsvp_value := 'going';
    END IF;
  ELSIF p_response = 'accepted' AND event_row.status = 'published' THEN
    SELECT count(*)::integer INTO going_count FROM event_rsvps
      WHERE event_id = p_event_id AND status = 'going';
    rsvp_value := CASE WHEN going_count < event_row.capacity THEN 'going' ELSE 'waitlisted' END;
    INSERT INTO event_rsvps (id, building_id, event_id, user_id, status)
      VALUES (gen_random_uuid(), building, p_event_id, actor, rsvp_value::rsvp_status)
      ON CONFLICT (event_id, user_id) DO UPDATE
        SET status = EXCLUDED.status, updated_at = now();
  END IF;

  RETURN jsonb_build_object(
    'status', p_response, 'eventStatus', event_row.status,
    'confirmed', confirmed, 'rsvpStatus', rsvp_value
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_agent_event(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.respond_to_event_invite(uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.publish_agent_event(jsonb) FROM borough_agent;
GRANT EXECUTE ON FUNCTION public.prepare_agent_event(jsonb) TO borough_agent;
GRANT EXECUTE ON FUNCTION public.respond_to_event_invite(uuid, text) TO borough_api;
