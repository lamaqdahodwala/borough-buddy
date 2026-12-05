CREATE TYPE event_invite_status AS ENUM (
  'pending', 'accepted', 'declined', 'withdrawn', 'expired'
);

ALTER TABLE events
  ADD COLUMN follow_up_event_id uuid REFERENCES events(id) ON DELETE SET NULL;

CREATE TABLE event_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status event_invite_status NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
CREATE INDEX event_invites_building_user_status_idx
  ON event_invites(building_id, user_id, status);
CREATE INDEX event_invites_expiry_idx
  ON event_invites(building_id, status, expires_at);

GRANT SELECT ON event_invites TO borough_api;
GRANT SELECT, INSERT, UPDATE ON event_invites TO borough_worker;

ALTER TABLE event_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_invites FORCE ROW LEVEL SECURITY;
CREATE POLICY event_invites_self_read ON event_invites FOR SELECT TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );
CREATE POLICY event_invites_worker_access ON event_invites FOR ALL TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid)
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

CREATE OR REPLACE FUNCTION public.can_read_event_invitation(
  p_event_id uuid,
  p_building_id uuid,
  p_status event_status
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN NULLIF(current_setting('app.user_id', true), '') IS NULL THEN false
    WHEN p_status = 'published' THEN
      NOT EXISTS (
        SELECT 1 FROM event_invites i
        WHERE i.event_id = p_event_id AND i.building_id = p_building_id
      ) OR EXISTS (
        SELECT 1 FROM event_invites i
        WHERE i.event_id = p_event_id AND i.building_id = p_building_id
          AND i.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND i.status IN ('pending', 'accepted')
      )
    WHEN p_status IN ('completed', 'cancelled') THEN
      NOT EXISTS (
        SELECT 1 FROM event_invites i
        WHERE i.event_id = p_event_id AND i.building_id = p_building_id
      ) OR EXISTS (
        SELECT 1 FROM event_invites i
        WHERE i.event_id = p_event_id AND i.building_id = p_building_id
          AND i.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      )
    WHEN p_status = 'draft' THEN EXISTS (
      SELECT 1 FROM event_invites i
      WHERE i.event_id = p_event_id AND i.building_id = p_building_id
        AND i.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND i.status IN ('pending', 'accepted')
    )
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION public.can_read_event_invitation(uuid, uuid, event_status) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_event_invitation(uuid, uuid, event_status) TO borough_api;

CREATE OR REPLACE FUNCTION public.event_invitation_accept_count(
  p_event_id uuid,
  p_building_id uuid
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM events e
    WHERE e.id = p_event_id AND e.building_id = p_building_id
      AND public.can_read_event_invitation(e.id, e.building_id, e.status)
  ) THEN (
    SELECT count(*)::integer FROM event_invites i
    WHERE i.event_id = p_event_id AND i.building_id = p_building_id
      AND i.status = 'accepted'
  ) ELSE 0 END
$$;
REVOKE ALL ON FUNCTION public.event_invitation_accept_count(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_invitation_accept_count(uuid, uuid) TO borough_api;

DROP POLICY events_member_read ON events;
CREATE POLICY events_member_read ON events FOR SELECT TO borough_api
  USING (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND public.can_read_event_invitation(id, building_id, status)
  );
