CREATE FUNCTION public.check_agent_event_confirmation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  policy record;
  place record;
  accepted_count integer;
BEGIN
  SELECT b.location, b.timezone, s.min_group_size, s.max_group_size,
         s.max_active_events, s.radius_meters,
         ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326) AS boundary
    INTO policy
    FROM buildings b
    JOIN building_settings s ON s.building_id = b.id
    JOIN pilot_areas pa ON pa.id = b.pilot_area_id
    WHERE b.id = NEW.building_id AND b.active AND s.agent_enabled
      AND pa.boundary_geojson IS NOT NULL
    FOR SHARE OF b, pa
    FOR UPDATE OF s;
  IF NOT FOUND OR NEW.building_id IS DISTINCT FROM
      NULLIF(current_setting('app.building_id', true), '')::uuid
    OR NEW.starts_at <= now() + interval '48 hours'
    OR NEW.starts_at > now() + interval '30 days'
    OR NEW.ends_at <= NEW.starts_at OR NEW.timezone <> policy.timezone
    OR NEW.cost_cents <> 0 OR NEW.min_participants < policy.min_group_size
    OR NEW.capacity > least(6, policy.max_group_size)
    OR NOT ST_Covers(policy.boundary, policy.location::geometry)
    OR (SELECT count(*) FROM events
      WHERE building_id = NEW.building_id AND status = 'published' AND ends_at > now()
    ) >= policy.max_active_events
    OR (SELECT count(*) FROM events
      WHERE building_id = NEW.building_id AND status IN ('published', 'completed')
        AND category = NEW.category AND starts_at > now() - interval '7 days'
    ) >= 2 THEN
    RAISE EXCEPTION 'POLICY_REJECTED' USING ERRCODE = 'P0001';
  END IF;

  IF NEW.amenity_id IS NOT NULL THEN
    SELECT a.accessibility, ST_Distance(a.location, policy.location) AS distance
      INTO place FROM amenities a
      WHERE a.id = NEW.amenity_id AND a.building_id = NEW.building_id
        AND a.verification_status = 'verified' AND a.public_access
        AND a.expires_at > now() AND a.cost_cents = 0
        AND length(trim(a.address)) > 0 AND cardinality(a.restrictions) = 0
        AND (a.capacity IS NULL OR a.capacity >= NEW.capacity)
        AND ST_DWithin(a.location, policy.location, policy.radius_meters)
        AND ST_Covers(policy.boundary, a.location::geometry)
        AND public.venue_open_at(a.open_hours, NEW.starts_at, NEW.ends_at, NEW.timezone)
      FOR SHARE;
  ELSE
    SELECT f.accessibility, 0::double precision AS distance
      INTO place FROM facilities f
      WHERE f.id = NEW.facility_id AND f.building_id = NEW.building_id
        AND f.active AND f.permission_confirmed AND cardinality(f.rules) = 0
        AND (f.capacity IS NULL OR f.capacity >= NEW.capacity)
        AND public.venue_open_at(f.open_hours, NEW.starts_at, NEW.ends_at, NEW.timezone)
      FOR SHARE;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNVERIFIED_VENUE' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*) INTO accepted_count
    FROM event_invites WHERE event_id = NEW.id AND building_id = NEW.building_id
      AND status = 'accepted';
  IF accepted_count < NEW.min_participants OR accepted_count > NEW.capacity OR EXISTS (
    SELECT 1 FROM event_invites i
    LEFT JOIN resident_profiles p ON p.building_id = i.building_id AND p.user_id = i.user_id
    WHERE i.event_id = NEW.id AND i.building_id = NEW.building_id AND i.status = 'accepted'
      AND (
        p.adult_confirmed_at IS NULL OR NOT p.opted_in_to_planning
        OR p.max_group_size < accepted_count OR p.max_walk_minutes * 80 < place.distance
        OR NOT (p.accessibility_needs <@ place.accessibility)
        OR NOT EXISTS (SELECT 1 FROM memberships m
          WHERE m.building_id = i.building_id AND m.user_id = i.user_id AND m.active)
        OR NOT EXISTS (SELECT 1 FROM resident_interests ri
          WHERE ri.building_id = i.building_id AND ri.user_id = i.user_id
            AND ri.interest = ANY(NEW.activity_tags))
        OR NOT EXISTS (SELECT 1 FROM availability_windows aw
          WHERE aw.building_id = i.building_id AND aw.user_id = i.user_id
            AND aw.weekday = extract(dow FROM NEW.starts_at AT TIME ZONE NEW.timezone)
            AND aw.start_minute <= (extract(hour FROM NEW.starts_at AT TIME ZONE NEW.timezone) * 60
              + extract(minute FROM NEW.starts_at AT TIME ZONE NEW.timezone))
            AND aw.end_minute >= (extract(hour FROM NEW.ends_at AT TIME ZONE NEW.timezone) * 60
              + extract(minute FROM NEW.ends_at AT TIME ZONE NEW.timezone)))
        OR EXISTS (SELECT 1 FROM event_rsvps r JOIN events other ON other.id = r.event_id
          WHERE r.building_id = i.building_id AND r.user_id = i.user_id AND r.status = 'going'
            AND other.id <> NEW.id AND other.status = 'published'
            AND other.starts_at < NEW.ends_at AND other.ends_at > NEW.starts_at)
        OR EXISTS (SELECT 1 FROM resident_blocks block
          JOIN event_invites peer ON peer.building_id = block.building_id
            AND peer.event_id = NEW.id AND peer.status = 'accepted'
            AND peer.user_id = CASE WHEN block.blocker_user_id = i.user_id
              THEN block.blocked_user_id ELSE block.blocker_user_id END
          WHERE block.building_id = i.building_id
            AND (block.blocker_user_id = i.user_id OR block.blocked_user_id = i.user_id))
      )
  ) THEN
    RAISE EXCEPTION 'INVITATION_ELIGIBILITY_CHANGED' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_agent_event_confirmation() FROM PUBLIC;

CREATE TRIGGER agent_event_confirmation_policy
  BEFORE UPDATE OF status ON public.events
  FOR EACH ROW
  WHEN (OLD.status = 'draft' AND NEW.status = 'published' AND NEW.source = 'agent')
  EXECUTE FUNCTION public.check_agent_event_confirmation();
