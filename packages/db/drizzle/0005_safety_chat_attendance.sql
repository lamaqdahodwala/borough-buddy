CREATE TABLE resident_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  blocker_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (blocker_user_id <> blocked_user_id),
  UNIQUE (building_id, blocker_user_id, blocked_user_id)
);
CREATE INDEX resident_blocks_target_idx ON resident_blocks(building_id, blocked_user_id, blocker_user_id);

CREATE TABLE resident_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('safety', 'harassment', 'spam', 'inappropriate', 'other')),
  details text CHECK (length(details) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target_user_id IS NULL OR target_user_id <> reporter_user_id)
);
CREATE INDEX resident_reports_building_created_idx ON resident_reports(building_id, created_at DESC);

CREATE TABLE event_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_messages_event_created_idx ON event_messages(building_id, event_id, created_at);

CREATE TABLE event_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attended boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
CREATE INDEX event_attendance_building_event_idx ON event_attendance(building_id, event_id);

GRANT SELECT ON resident_blocks TO borough_api;
GRANT SELECT ON event_messages TO borough_api;
GRANT SELECT, INSERT, UPDATE ON event_attendance TO borough_api;
GRANT DELETE ON event_feedback TO borough_api;
GRANT SELECT ON resident_blocks, resident_reports, event_messages, event_attendance TO borough_worker;

ALTER TABLE resident_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE resident_blocks FORCE ROW LEVEL SECURITY;
CREATE POLICY resident_blocks_self_read ON resident_blocks FOR SELECT TO borough_api
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid AND blocker_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY resident_blocks_worker_read ON resident_blocks FOR SELECT TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE resident_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE resident_reports FORCE ROW LEVEL SECURITY;
CREATE POLICY resident_reports_worker_read ON resident_reports FOR SELECT TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE event_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_attendance FORCE ROW LEVEL SECURITY;
CREATE POLICY event_attendance_self ON event_attendance FOR ALL TO borough_api
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid AND user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM events e JOIN event_rsvps r ON r.event_id = e.id AND r.building_id = e.building_id
      WHERE e.id = event_attendance.event_id AND e.building_id = event_attendance.building_id
        AND e.status = 'completed' AND r.user_id = event_attendance.user_id AND r.status = 'going'));
CREATE POLICY event_attendance_worker_read ON event_attendance FOR SELECT TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

CREATE OR REPLACE FUNCTION public.can_access_event_chat(p_event_id uuid, p_building_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM events e JOIN event_rsvps r ON r.event_id = e.id AND r.building_id = e.building_id
    WHERE e.id = p_event_id AND e.building_id = p_building_id AND e.status IN ('published', 'completed')
      AND r.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid AND r.status = 'going'
      AND p_building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
      AND e.ends_at > now() - interval '24 hours'
  )
$$;
REVOKE ALL ON FUNCTION public.can_access_event_chat(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_event_chat(uuid, uuid) TO borough_api;

ALTER TABLE event_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY event_messages_worker_read ON event_messages FOR SELECT TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);
CREATE POLICY event_messages_participant_read ON event_messages FOR SELECT TO borough_api
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND public.can_access_event_chat(event_id, building_id)
    AND NOT EXISTS (SELECT 1 FROM resident_blocks b WHERE b.building_id = event_messages.building_id
      AND ((b.blocker_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid AND b.blocked_user_id = event_messages.user_id)
        OR (b.blocker_user_id = event_messages.user_id AND b.blocked_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid))));

CREATE OR REPLACE FUNCTION public.get_event_chat_messages(p_event_id uuid)
RETURNS TABLE(message_id uuid, sender_id uuid, sender_name text, body text, created_at timestamptz, is_mine boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.id, m.user_id, rp.first_name, m.body, m.created_at,
    m.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
  FROM event_messages m JOIN resident_profiles rp ON rp.building_id = m.building_id AND rp.user_id = m.user_id
  WHERE m.event_id = p_event_id AND m.building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND public.can_access_event_chat(m.event_id, m.building_id)
    AND NOT EXISTS (SELECT 1 FROM resident_blocks b WHERE b.building_id = m.building_id
      AND ((b.blocker_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid AND b.blocked_user_id = m.user_id)
        OR (b.blocker_user_id = m.user_id AND b.blocked_user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)))
  ORDER BY m.created_at DESC LIMIT 100
$$;
REVOKE ALL ON FUNCTION public.get_event_chat_messages(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_event_chat_messages(uuid) TO borough_api;

CREATE OR REPLACE FUNCTION public.send_event_chat_message(p_event_id uuid, p_body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  actor uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  building uuid := NULLIF(current_setting('app.building_id', true), '')::uuid;
  message_id uuid := gen_random_uuid();
  clean_body text := btrim(p_body);
BEGIN
  IF actor IS NULL OR building IS NULL OR clean_body = '' OR length(clean_body) > 500
    OR NOT public.can_access_event_chat(p_event_id, building) THEN
    RAISE EXCEPTION 'CHAT_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO event_messages(id, building_id, event_id, user_id, body) VALUES(message_id, building, p_event_id, actor, clean_body);
  INSERT INTO notifications(id, building_id, user_id, event_id, type, title, body, dedupe_key)
    SELECT gen_random_uuid(), r.building_id, r.user_id, p_event_id, 'message', 'New group message',
      'Someone sent a message to your meetup group.', 'message:' || message_id::text || ':' || r.user_id::text
    FROM event_rsvps r WHERE r.event_id = p_event_id AND r.building_id = building AND r.status = 'going' AND r.user_id <> actor
    ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN message_id;
END;
$$;
REVOKE ALL ON FUNCTION public.send_event_chat_message(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_event_chat_message(uuid, text) TO borough_api;

CREATE OR REPLACE FUNCTION public.block_event_participant(p_event_id uuid, p_target uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor uuid := NULLIF(current_setting('app.user_id', true), '')::uuid; building uuid := NULLIF(current_setting('app.building_id', true), '')::uuid;
BEGIN
  IF actor IS NULL OR building IS NULL OR p_target = actor OR NOT public.can_access_event_chat(p_event_id, building)
    OR NOT EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = p_event_id AND r.building_id = building AND r.user_id = p_target AND r.status = 'going') THEN
    RAISE EXCEPTION 'PARTICIPANT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO resident_blocks(building_id, blocker_user_id, blocked_user_id) VALUES(building, actor, p_target)
    ON CONFLICT (building_id, blocker_user_id, blocked_user_id) DO NOTHING;
  INSERT INTO audit_log(id, building_id, actor_type, actor_id, action, subject_type, subject_id, metadata)
    VALUES(gen_random_uuid(), building, 'resident', actor, 'resident.blocked', 'resident', p_target, jsonb_build_object('eventId', p_event_id));
END;
$$;
REVOKE ALL ON FUNCTION public.block_event_participant(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.block_event_participant(uuid, uuid) TO borough_api;

CREATE OR REPLACE FUNCTION public.report_event_participant(p_event_id uuid, p_target uuid, p_category text, p_details text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor uuid := NULLIF(current_setting('app.user_id', true), '')::uuid; building uuid := NULLIF(current_setting('app.building_id', true), '')::uuid; report_id uuid := gen_random_uuid();
BEGIN
  IF actor IS NULL OR building IS NULL OR p_category NOT IN ('safety','harassment','spam','inappropriate','other') OR length(coalesce(p_details, '')) > 1000
    OR NOT public.can_access_event_chat(p_event_id, building)
    OR (p_target IS NOT NULL AND (p_target = actor OR NOT EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = p_event_id AND r.building_id = building AND r.user_id = p_target AND r.status = 'going'))) THEN
    RAISE EXCEPTION 'REPORT_NOT_ALLOWED' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO resident_reports(id, building_id, event_id, reporter_user_id, target_user_id, category, details)
    VALUES(report_id, building, p_event_id, actor, p_target, p_category, nullif(btrim(p_details), ''));
  INSERT INTO audit_log(id, building_id, actor_type, actor_id, action, subject_type, subject_id, metadata)
    VALUES(gen_random_uuid(), building, 'resident', actor, 'resident.reported', 'event', p_event_id,
      jsonb_build_object('reportId', report_id, 'category', p_category, 'hasTarget', p_target IS NOT NULL));
  RETURN report_id;
END;
$$;
REVOKE ALL ON FUNCTION public.report_event_participant(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_event_participant(uuid, uuid, text, text) TO borough_api;

CREATE OR REPLACE FUNCTION public.withdraw_event_invitation(p_event_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor uuid := NULLIF(current_setting('app.user_id', true), '')::uuid; building uuid := NULLIF(current_setting('app.building_id', true), '')::uuid;
BEGIN
  UPDATE event_invites i SET status = 'withdrawn', responded_at = now() FROM events e
  WHERE i.event_id = p_event_id AND i.building_id = building AND i.user_id = actor AND i.status = 'accepted'
    AND e.id = i.event_id AND e.status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_CLOSED' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO audit_log(id, building_id, actor_type, actor_id, action, subject_type, subject_id, metadata)
    VALUES(gen_random_uuid(), building, 'resident', actor, 'event.invitation_withdrawn', 'event', p_event_id, '{}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.withdraw_event_invitation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.withdraw_event_invitation(uuid) TO borough_api;

CREATE OR REPLACE VIEW public.worker_feedback_targets WITH (security_barrier = true) AS
  SELECT r.building_id, r.event_id, r.user_id FROM event_rsvps r
  JOIN events e ON e.id = r.event_id AND e.building_id = r.building_id
  LEFT JOIN event_attendance a ON a.event_id = r.event_id AND a.user_id = r.user_id
  WHERE r.status = 'going' AND e.status = 'completed' AND e.ends_at < now() - interval '6 hours' AND a.id IS NULL;
GRANT SELECT ON public.worker_feedback_targets TO borough_worker;

CREATE OR REPLACE FUNCTION public.validate_event_invite_acceptance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE event_row events%ROWTYPE; actor_building uuid := NULLIF(current_setting('app.building_id', true), '')::uuid;
BEGIN
  IF NEW.status <> 'accepted' OR OLD.status <> 'pending' THEN RETURN NEW; END IF;
  SELECT * INTO event_row FROM events WHERE id = NEW.event_id AND building_id = NEW.building_id;
  IF NOT FOUND OR actor_building IS DISTINCT FROM NEW.building_id
    OR NOT EXISTS (SELECT 1 FROM memberships m WHERE m.building_id = NEW.building_id AND m.user_id = NEW.user_id AND m.active = true)
    OR NOT EXISTS (SELECT 1 FROM resident_profiles p WHERE p.building_id = NEW.building_id AND p.user_id = NEW.user_id
      AND p.opted_in_to_planning = true AND p.max_group_size >= event_row.min_participants)
    OR NOT EXISTS (SELECT 1 FROM resident_interests ri WHERE ri.building_id = NEW.building_id AND ri.user_id = NEW.user_id
      AND ri.interest = ANY(event_row.activity_tags))
    OR NOT EXISTS (SELECT 1 FROM availability_windows aw WHERE aw.building_id = NEW.building_id AND aw.user_id = NEW.user_id
      AND aw.weekday = extract(dow FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
      AND aw.start_minute <= extract(hour FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer * 60
        + extract(minute FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
      AND aw.end_minute >= extract(hour FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer * 60
        + extract(minute FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer)
    OR EXISTS (SELECT 1 FROM resident_profiles p WHERE p.building_id = NEW.building_id AND p.user_id = NEW.user_id
      AND ((event_row.amenity_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM amenities a WHERE a.id = event_row.amenity_id AND p.accessibility_needs <@ a.accessibility))
        OR (event_row.facility_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM facilities f WHERE f.id = event_row.facility_id AND p.accessibility_needs <@ f.accessibility))))
    OR EXISTS (SELECT 1 FROM resident_blocks b JOIN event_invites i ON i.building_id = b.building_id
      AND i.event_id = NEW.event_id AND i.user_id = CASE WHEN b.blocker_user_id = NEW.user_id THEN b.blocked_user_id ELSE b.blocker_user_id END
      WHERE b.building_id = NEW.building_id AND (b.blocker_user_id = NEW.user_id OR b.blocked_user_id = NEW.user_id)
        AND i.user_id <> NEW.user_id AND i.status IN ('pending','accepted'))
    OR EXISTS (SELECT 1 FROM event_rsvps r JOIN events other ON other.id = r.event_id
      WHERE r.building_id = NEW.building_id AND r.user_id = NEW.user_id AND r.status = 'going'
        AND other.id <> NEW.event_id AND other.status = 'published'
        AND other.starts_at < event_row.ends_at AND other.ends_at > event_row.starts_at)
    OR EXISTS (SELECT 1 FROM event_invites i JOIN events other ON other.id = i.event_id
      WHERE i.building_id = NEW.building_id AND i.user_id = NEW.user_id AND i.event_id <> NEW.event_id
        AND i.status = 'accepted' AND other.status = 'draft'
        AND other.starts_at < event_row.ends_at AND other.ends_at > event_row.starts_at) THEN
    RAISE EXCEPTION 'INVITATION_ELIGIBILITY_CHANGED' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER event_invite_acceptance_eligibility
  BEFORE UPDATE OF status ON event_invites
  FOR EACH ROW EXECUTE FUNCTION public.validate_event_invite_acceptance();
REVOKE ALL ON FUNCTION public.validate_event_invite_acceptance() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.exclude_blocked_or_conflicted_invitees()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE event_row events%ROWTYPE; existing_count integer;
BEGIN
  IF NEW.status <> 'pending' THEN RETURN NEW; END IF;
  SELECT * INTO event_row FROM events WHERE id = NEW.event_id AND building_id = NEW.building_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT count(*)::integer INTO existing_count FROM event_invites
    WHERE event_id = NEW.event_id AND status IN ('pending','accepted');
  IF existing_count >= event_row.capacity THEN RETURN NULL; END IF;
  IF EXISTS (
    SELECT 1 FROM resident_blocks b JOIN event_invites i
      ON i.building_id = b.building_id AND i.event_id = NEW.event_id
      AND i.user_id = CASE WHEN b.blocker_user_id = NEW.user_id THEN b.blocked_user_id ELSE b.blocker_user_id END
    WHERE b.building_id = NEW.building_id AND (b.blocker_user_id = NEW.user_id OR b.blocked_user_id = NEW.user_id)
      AND i.user_id <> NEW.user_id AND i.status IN ('pending','accepted')
  ) OR EXISTS (
    SELECT 1 FROM event_rsvps r JOIN events e ON e.id = r.event_id
    WHERE r.building_id = NEW.building_id AND r.user_id = NEW.user_id AND r.status = 'going'
      AND e.id <> NEW.event_id AND e.status = 'published'
      AND e.starts_at < event_row.ends_at AND e.ends_at > event_row.starts_at
  ) OR EXISTS (
    SELECT 1 FROM event_invites i JOIN events e ON e.id = i.event_id
    WHERE i.building_id = NEW.building_id AND i.user_id = NEW.user_id
      AND i.event_id <> NEW.event_id AND i.status = 'accepted' AND e.status = 'draft'
      AND e.starts_at < event_row.ends_at AND e.ends_at > event_row.starts_at
  ) THEN RETURN NULL; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER event_invite_cohort_constraints
  BEFORE INSERT ON event_invites FOR EACH ROW
  EXECUTE FUNCTION public.exclude_blocked_or_conflicted_invitees();
REVOKE ALL ON FUNCTION public.exclude_blocked_or_conflicted_invitees() FROM PUBLIC;
