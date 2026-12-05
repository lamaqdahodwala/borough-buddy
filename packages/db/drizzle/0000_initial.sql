CREATE EXTENSION IF NOT EXISTS postgis;

DO $$ BEGIN
  CREATE ROLE borough_api NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE ROLE borough_auth NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE ROLE borough_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE ROLE borough_agent NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TYPE event_status AS ENUM ('draft', 'published', 'completed', 'cancelled');
CREATE TYPE rsvp_status AS ENUM ('going', 'waitlisted', 'cancelled');
CREATE TYPE verification_status AS ENUM ('unverified', 'verified', 'rejected');
CREATE TYPE notification_type AS ENUM ('published', 'reminder', 'waitlist', 'cancellation', 'feedback');

CREATE TABLE users (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  image text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX sessions_user_id_idx ON sessions(user_id);
CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  account_id text NOT NULL,
  provider_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX accounts_user_id_idx ON accounts(user_id);
CREATE TABLE verifications (
  id uuid PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pilot_areas (
  id uuid PRIMARY KEY,
  nta_code text NOT NULL UNIQUE,
  name text NOT NULL,
  boundary_geojson jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE buildings (
  id uuid PRIMARY KEY,
  pilot_area_id uuid NOT NULL REFERENCES pilot_areas(id) ON DELETE RESTRICT,
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'America/New_York',
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  location geography(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
  ) STORED,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (latitude BETWEEN -90 AND 90),
  CHECK (longitude BETWEEN -180 AND 180)
);
CREATE INDEX buildings_pilot_area_id_idx ON buildings(pilot_area_id);
CREATE INDEX buildings_location_gix ON buildings USING GIST(location);
CREATE TABLE building_settings (
  building_id uuid PRIMARY KEY REFERENCES buildings(id) ON DELETE CASCADE,
  agent_enabled boolean NOT NULL DEFAULT false,
  min_group_size integer NOT NULL DEFAULT 4 CHECK (min_group_size >= 4),
  max_group_size integer NOT NULL DEFAULT 12 CHECK (max_group_size <= 20 AND max_group_size >= min_group_size),
  max_active_events integer NOT NULL DEFAULT 4 CHECK (max_active_events > 0),
  radius_meters integer NOT NULL DEFAULT 1200 CHECK (radius_meters BETWEEN 100 AND 10000),
  quiet_start_minute integer NOT NULL DEFAULT 480,
  quiet_end_minute integer NOT NULL DEFAULT 1320,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE facilities (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  capacity integer CHECK (capacity IS NULL OR capacity > 0),
  open_hours jsonb,
  accessibility text[] NOT NULL DEFAULT '{}',
  rules text[] NOT NULL DEFAULT '{}',
  permission_confirmed boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX facilities_building_id_idx ON facilities(building_id);

CREATE TABLE memberships (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memberships_building_user_idx ON memberships(building_id, user_id);
CREATE UNIQUE INDEX memberships_one_active_per_user_idx ON memberships(user_id) WHERE active = true;
CREATE TABLE invite_codes (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invite_codes_building_id_idx ON invite_codes(building_id);
CREATE TABLE resident_profiles (
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_name text NOT NULL,
  adult_confirmed_at timestamptz NOT NULL,
  social_style text NOT NULL,
  max_group_size integer NOT NULL DEFAULT 8 CHECK (max_group_size BETWEEN 4 AND 15),
  max_walk_minutes integer NOT NULL DEFAULT 15 CHECK (max_walk_minutes BETWEEN 5 AND 30),
  opted_in_to_planning boolean NOT NULL DEFAULT false,
  consent_version text NOT NULL,
  household_size_band text,
  child_age_bands text[] NOT NULL DEFAULT '{}',
  accessibility_needs text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (building_id, user_id)
);
CREATE INDEX resident_profiles_building_optin_idx ON resident_profiles(building_id, opted_in_to_planning);
CREATE TABLE resident_interests (
  building_id uuid NOT NULL,
  user_id uuid NOT NULL,
  interest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (building_id, user_id, interest),
  FOREIGN KEY (building_id, user_id) REFERENCES resident_profiles(building_id, user_id) ON DELETE CASCADE
);
CREATE INDEX resident_interests_building_interest_idx ON resident_interests(building_id, interest);
CREATE TABLE availability_windows (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL,
  user_id uuid NOT NULL,
  weekday integer NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute integer NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute integer NOT NULL CHECK (end_minute BETWEEN 1 AND 1440 AND end_minute > start_minute),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (building_id, user_id) REFERENCES resident_profiles(building_id, user_id) ON DELETE CASCADE
);
CREATE INDEX availability_building_weekday_idx ON availability_windows(building_id, weekday);

CREATE TABLE amenities (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  source text NOT NULL,
  source_id text,
  name text NOT NULL,
  address text NOT NULL,
  category text NOT NULL,
  neighborhood text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  location geography(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
  ) STORED,
  public_access boolean NOT NULL DEFAULT false,
  open_hours jsonb,
  capacity integer CHECK (capacity IS NULL OR capacity > 0),
  cost_cents integer NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  accessibility text[] NOT NULL DEFAULT '{}',
  restrictions text[] NOT NULL DEFAULT '{}',
  verification_status verification_status NOT NULL DEFAULT 'unverified',
  verified_by text,
  verified_at timestamptz,
  last_checked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (latitude BETWEEN -90 AND 90),
  CHECK (longitude BETWEEN -180 AND 180),
  CHECK (verification_status <> 'verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE INDEX amenities_building_verified_idx ON amenities(building_id, verification_status);
CREATE INDEX amenities_location_gix ON amenities USING GIST(location);
CREATE UNIQUE INDEX amenities_building_source_idx ON amenities(building_id, source, source_id) WHERE source_id IS NOT NULL;

CREATE TABLE agent_runs (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL,
  prompt_version text NOT NULL DEFAULT 'deterministic-v1',
  eligible_count integer NOT NULL DEFAULT 0,
  summary jsonb NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_runs_building_started_idx ON agent_runs(building_id, started_at);
CREATE TABLE events (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  agent_run_id uuid REFERENCES agent_runs(id) ON DELETE SET NULL,
  source text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL,
  activity_tags text[] NOT NULL DEFAULT '{}',
  rationale text NOT NULL,
  expected_attendance integer NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  timezone text NOT NULL,
  status event_status NOT NULL DEFAULT 'draft',
  capacity integer NOT NULL,
  min_participants integer NOT NULL,
  cost_cents integer NOT NULL DEFAULT 0,
  facility_id uuid REFERENCES facilities(id) ON DELETE RESTRICT,
  amenity_id uuid REFERENCES amenities(id) ON DELETE RESTRICT,
  custom_place_label text,
  published_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(facility_id, amenity_id, custom_place_label) = 1),
  CHECK (capacity > 0 AND min_participants >= 4 AND min_participants <= capacity AND capacity <= 20),
  CHECK (cost_cents = 0),
  CHECK (ends_at > starts_at),
  CHECK (source <> 'agent' OR agent_run_id IS NOT NULL)
);
CREATE INDEX events_building_status_start_idx ON events(building_id, status, starts_at);
CREATE INDEX events_agent_run_id_idx ON events(agent_run_id);
CREATE TABLE event_rsvps (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status rsvp_status NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
CREATE INDEX event_rsvps_building_event_status_idx ON event_rsvps(building_id, event_id, status);
CREATE INDEX event_rsvps_waitlist_order_idx ON event_rsvps(building_id, event_id, status, created_at);
CREATE TABLE event_feedback (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enjoyment integer NOT NULL CHECK (enjoyment BETWEEN 1 AND 5),
  felt_safe boolean NOT NULL,
  would_meet_again boolean NOT NULL,
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
CREATE INDEX event_feedback_building_event_idx ON event_feedback(building_id, event_id);
CREATE TABLE notifications (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  type notification_type NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  read_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_building_user_created_idx ON notifications(building_id, user_id, created_at DESC);
CREATE TABLE push_tokens (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  platform text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_building_user_active_idx ON push_tokens(building_id, user_id, active);
CREATE TABLE agent_actions (
  id uuid PRIMARY KEY,
  building_id uuid NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  agent_run_id uuid NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  action text NOT NULL,
  input_hash text NOT NULL,
  outcome text NOT NULL,
  reason_codes text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_actions_building_run_idx ON agent_actions(building_id, agent_run_id);
CREATE TABLE audit_log (
  id uuid PRIMARY KEY,
  building_id uuid REFERENCES buildings(id) ON DELETE SET NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('resident', 'agent', 'operator', 'system')),
  actor_id uuid,
  action text NOT NULL,
  subject_type text NOT NULL,
  subject_id uuid,
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_building_created_idx ON audit_log(building_id, created_at);
CREATE INDEX audit_log_subject_idx ON audit_log(subject_type, subject_id);

CREATE OR REPLACE FUNCTION public.redeem_invite(p_hash text, p_user_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  selected_code invite_codes%ROWTYPE;
  existing_building uuid;
BEGIN
  IF p_user_id IS DISTINCT FROM NULLIF(current_setting('app.user_id', true), '')::uuid THEN
    RAISE EXCEPTION 'USER_CONTEXT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;
  SELECT building_id INTO existing_building FROM memberships
    WHERE user_id = p_user_id AND active = true LIMIT 1;
  IF existing_building IS NOT NULL THEN
    RETURN existing_building;
  END IF;
  SELECT * INTO selected_code FROM invite_codes
    WHERE code_hash = p_hash AND disabled_at IS NULL
      AND (expires_at IS NULL OR expires_at > now())
      AND (max_uses IS NULL OR used_count < max_uses)
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_INVITE' USING ERRCODE = 'P0001';
  END IF;
  UPDATE invite_codes SET used_count = used_count + 1 WHERE id = selected_code.id;
  INSERT INTO memberships (id, building_id, user_id, active)
    VALUES (gen_random_uuid(), selected_code.building_id, p_user_id, true);
  RETURN selected_code.building_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rsvp_counts(p_event_id uuid, p_building_id uuid)
RETURNS TABLE(going_count bigint, waitlist_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*) FILTER (WHERE status = 'going'),
         count(*) FILTER (WHERE status = 'waitlisted')
  FROM event_rsvps
  WHERE event_id = p_event_id AND building_id = p_building_id
    AND p_building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION public.cancel_event_rsvp(
  p_event_id uuid,
  p_user_id uuid,
  p_building_id uuid
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  current_status rsvp_status;
  promoted_user uuid;
BEGIN
  IF p_user_id IS DISTINCT FROM NULLIF(current_setting('app.user_id', true), '')::uuid
    OR p_building_id IS DISTINCT FROM NULLIF(current_setting('app.building_id', true), '')::uuid THEN
    RAISE EXCEPTION 'USER_CONTEXT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;
  SELECT r.status INTO current_status
    FROM event_rsvps r
    WHERE r.event_id = p_event_id AND r.user_id = p_user_id
      AND r.building_id = p_building_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE event_rsvps
    SET status = 'cancelled', updated_at = now()
    WHERE event_id = p_event_id AND user_id = p_user_id
      AND building_id = p_building_id AND status <> 'cancelled';
  IF current_status <> 'going' OR NOT EXISTS (
    SELECT 1 FROM events
    WHERE id = p_event_id AND building_id = p_building_id
      AND status = 'published' AND starts_at > now()
  ) THEN
    RETURN false;
  END IF;
  SELECT user_id INTO promoted_user
    FROM event_rsvps
    WHERE event_id = p_event_id AND building_id = p_building_id
      AND status = 'waitlisted'
    ORDER BY created_at ASC
    FOR UPDATE SKIP LOCKED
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

CREATE OR REPLACE FUNCTION public.get_agent_context(p_building_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'buildingId', b.id,
    'timezone', b.timezone,
    'eligibleResidentCount', eligible.count,
    'minimumGroupSize', s.min_group_size,
    'maximumGroupSize', s.max_group_size,
    'groupSizePreference', CASE WHEN eligible.count >= 5
      THEN coalesce(group_preference.value, s.max_group_size) ELSE s.max_group_size END,
    'maximumActiveEvents', s.max_active_events,
    'radiusMeters', s.radius_meters,
    'interestCounts', coalesce(interests.counts, '{}'::jsonb),
    'availabilityCounts', coalesce(availability.counts, '{}'::jsonb),
    'accessibilityCounts', coalesce(accessibility.counts, '{}'::jsonb),
    'verifiedPlaces', coalesce(places.items, '[]'::jsonb),
    'recentCategoryCounts', coalesce(history.counts, '{}'::jsonb),
    'activeEventCount', coalesce(active_events.count, 0)
  )
  FROM buildings b
  JOIN pilot_areas pa ON pa.id = b.pilot_area_id
  JOIN building_settings s ON s.building_id = b.id AND s.agent_enabled = true
  CROSS JOIN LATERAL (
    SELECT count(*)::integer AS count
    FROM resident_profiles p
    WHERE p.building_id = b.id AND p.opted_in_to_planning = true
      AND p.adult_confirmed_at IS NOT NULL
  ) eligible
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(interest, n) AS counts
    FROM (
      SELECT ri.interest, count(*)::integer AS n
      FROM resident_interests ri
      JOIN resident_profiles rp USING (building_id, user_id)
      WHERE ri.building_id = b.id AND rp.opted_in_to_planning = true
      GROUP BY ri.interest HAVING count(*) >= 3
    ) x
  ) interests ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(weekday::text, n) AS counts
    FROM (
      SELECT a.weekday, count(DISTINCT a.user_id)::integer AS n
      FROM availability_windows a
      JOIN resident_profiles rp USING (building_id, user_id)
      WHERE a.building_id = b.id AND rp.opted_in_to_planning = true
      GROUP BY a.weekday HAVING count(DISTINCT a.user_id) >= 3
    ) x
  ) availability ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(need, n) AS counts
    FROM (
      SELECT need, count(*)::integer AS n
      FROM resident_profiles rp, unnest(rp.accessibility_needs) AS need
      WHERE rp.building_id = b.id AND rp.opted_in_to_planning = true
      GROUP BY need HAVING count(*) >= 3
    ) x
  ) accessibility ON true
  LEFT JOIN LATERAL (
    SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY rp.max_group_size)::integer AS value
    FROM resident_profiles rp
    WHERE rp.building_id = b.id AND rp.opted_in_to_planning = true
  ) group_preference ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(candidate) AS items
    FROM (
      SELECT jsonb_build_object(
        'id', a.id, 'name', a.name, 'kind', 'amenity', 'category', a.category,
        'neighborhood', a.neighborhood,
        'distanceMeters', round(ST_Distance(a.location, b.location))::integer,
        'publicAccess', a.public_access, 'capacity', a.capacity,
        'costCents', a.cost_cents, 'accessibility', a.accessibility,
        'restrictions', a.restrictions, 'verified', true,
        'permissionConfirmed', true, 'openHours', a.open_hours
      ) AS candidate
      FROM amenities a
      WHERE a.building_id = b.id AND a.verification_status = 'verified'
        AND (a.expires_at IS NULL OR a.expires_at > now())
        AND a.public_access = true
        AND ST_DWithin(a.location, b.location, s.radius_meters)
        AND NOT EXISTS (SELECT 1 FROM resident_profiles rp
          WHERE rp.building_id = b.id AND rp.opted_in_to_planning = true
            AND ST_Distance(a.location, b.location) > rp.max_walk_minutes * 80)
        AND NOT EXISTS (SELECT 1 FROM resident_profiles rp
          CROSS JOIN LATERAL unnest(rp.accessibility_needs) AS need
          WHERE rp.building_id = b.id AND rp.opted_in_to_planning = true
            AND NOT (a.accessibility @> ARRAY[need]))
        AND pa.boundary_geojson IS NOT NULL
        AND ST_Covers(
          ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326),
          a.location::geometry
        )
      UNION ALL
      SELECT jsonb_build_object(
        'id', f.id, 'name', f.name, 'kind', 'facility', 'category', 'community',
        'neighborhood', pa.name, 'distanceMeters', 0,
        'publicAccess', true, 'capacity', f.capacity, 'costCents', 0,
        'accessibility', f.accessibility, 'restrictions', f.rules,
        'verified', f.permission_confirmed,
        'permissionConfirmed', f.permission_confirmed, 'openHours', f.open_hours
      ) AS candidate
      FROM facilities f
      WHERE f.building_id = b.id AND f.active = true
        AND f.permission_confirmed = true AND f.open_hours IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM resident_profiles rp
          CROSS JOIN LATERAL unnest(rp.accessibility_needs) AS need
          WHERE rp.building_id = b.id AND rp.opted_in_to_planning = true
            AND NOT (f.accessibility @> ARRAY[need]))
    ) place_candidates
  ) places ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(category, n) AS counts
    FROM (
      SELECT category, count(*)::integer AS n
      FROM events
      WHERE building_id = b.id AND starts_at > now() - interval '14 days'
        AND status IN ('completed', 'cancelled')
      GROUP BY category
    ) x
  ) history ON true
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS count FROM events
    WHERE building_id = b.id AND status = 'published'
      AND starts_at > now()
  ) active_events ON true
  WHERE b.id = p_building_id AND b.id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND b.active = true
    AND pa.boundary_geojson IS NOT NULL
    AND ST_Covers(
      ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326),
      b.location::geometry
    )
$$;

CREATE OR REPLACE FUNCTION public.venue_open_at(
  p_hours jsonb,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_timezone text
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH local_time AS (
    SELECT
      p_starts_at AT TIME ZONE p_timezone AS local_start,
      p_ends_at AT TIME ZONE p_timezone AS local_end
  ), opening AS (
    SELECT p_hours->(CASE extract(dow FROM local_start)::integer
        WHEN 0 THEN 'sunday'
        WHEN 1 THEN 'monday'
        WHEN 2 THEN 'tuesday'
        WHEN 3 THEN 'wednesday'
        WHEN 4 THEN 'thursday'
        WHEN 5 THEN 'friday'
        ELSE 'saturday'
      END) AS hours,
      local_start, local_end
    FROM local_time
  )
  SELECT coalesce(
    hours IS NOT NULL
    AND (hours->>'open')::time <= local_start::time
    AND (hours->>'close')::time >= local_end::time
    AND local_end > local_start,
    false
  )
  FROM opening
$$;

CREATE OR REPLACE FUNCTION public.publish_agent_event(p_event jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inserted_id uuid := gen_random_uuid();
  building uuid := (p_event->>'buildingId')::uuid;
  run_id uuid := (p_event->>'agentRunId')::uuid;
  amenity uuid := nullif(p_event->>'amenityId', '')::uuid;
  facility uuid := nullif(p_event->>'facilityId', '')::uuid;
BEGIN
  IF building IS DISTINCT FROM NULLIF(current_setting('app.building_id', true), '')::uuid
    OR run_id IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM agent_runs r
      WHERE r.id = run_id AND r.building_id = building AND r.status = 'running'
    )
    OR (p_event->>'source') IS DISTINCT FROM 'agent'
    OR (p_event->>'costCents')::integer <> 0
    OR (p_event->>'minParticipants')::integer < 4
    OR (p_event->>'capacity')::integer > 20
    OR (p_event->>'capacity')::integer < (p_event->>'minParticipants')::integer
    OR (p_event->>'expectedAttendance')::integer < (p_event->>'minParticipants')::integer
    OR (p_event->>'expectedAttendance')::integer > (p_event->>'capacity')::integer
    OR nullif(trim(p_event->>'rationale'), '') IS NULL
    OR (p_event->>'startsAt')::timestamptz < now() + interval '5 days'
    OR (p_event->>'startsAt')::timestamptz > now() + interval '30 days'
    OR (p_event->>'endsAt')::timestamptz <= (p_event->>'startsAt')::timestamptz THEN
    RAISE EXCEPTION 'POLICY_REJECTED' USING ERRCODE = 'P0001';
  END IF;
  IF ((p_event->>'startsAt')::timestamptz AT TIME ZONE (p_event->>'timezone'))::time < time '08:00'
    OR ((p_event->>'startsAt')::timestamptz AT TIME ZONE (p_event->>'timezone'))::time >= time '22:00'
    OR ((p_event->>'endsAt')::timestamptz AT TIME ZONE (p_event->>'timezone'))::date
      <> ((p_event->>'startsAt')::timestamptz AT TIME ZONE (p_event->>'timezone'))::date
    OR ((p_event->>'endsAt')::timestamptz AT TIME ZONE (p_event->>'timezone'))::time > time '22:00'
    OR concat_ws(' ', p_event->>'title', p_event->>'description') ~* '\m(alcohol|beer|wine|cocktail|dating|romantic|political|religious|solicit|sexual|violent|protest|campaign|fundraiser)\M'
    OR NOT EXISTS (
      SELECT 1
      FROM buildings b
      JOIN building_settings s ON s.building_id = b.id
      JOIN pilot_areas pa ON pa.id = b.pilot_area_id
      WHERE b.id = building AND b.active = true AND s.agent_enabled = true
        AND pa.boundary_geojson IS NOT NULL
        AND (p_event->>'minParticipants')::integer >= s.min_group_size
        AND (p_event->>'capacity')::integer <= s.max_group_size
        AND ST_Covers(
          ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326),
          b.location::geometry
        )
        AND b.timezone = p_event->>'timezone'
        AND (SELECT count(*) FROM events e
          WHERE e.building_id = building AND e.status = 'published'
            AND e.starts_at > now()
        ) < s.max_active_events
        AND (SELECT count(*) FROM events e
          WHERE e.building_id = building AND e.category = p_event->>'category'
            AND e.starts_at > now() - interval '7 days'
        ) < 2
    ) THEN
    RAISE EXCEPTION 'POLICY_REJECTED' USING ERRCODE = 'P0001';
  END IF;
  IF (amenity IS NULL) = (facility IS NULL) THEN
    RAISE EXCEPTION 'INVALID_LOCATION' USING ERRCODE = 'P0001';
  END IF;
  IF amenity IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM amenities a
    JOIN buildings b ON b.id = a.building_id
    JOIN building_settings s ON s.building_id = b.id
    JOIN pilot_areas pa ON pa.id = b.pilot_area_id
    WHERE a.id = amenity AND a.building_id = building
      AND a.verification_status = 'verified' AND a.public_access = true
      AND length(trim(a.address)) > 0
      AND (a.expires_at IS NULL OR a.expires_at > now())
      AND a.cost_cents = 0 AND cardinality(a.restrictions) = 0
      AND a.open_hours IS NOT NULL
      AND public.venue_open_at(
        a.open_hours,
        (p_event->>'startsAt')::timestamptz,
        (p_event->>'endsAt')::timestamptz,
        p_event->>'timezone'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM resident_profiles rp
        CROSS JOIN LATERAL unnest(rp.accessibility_needs) AS need
        WHERE rp.building_id = building AND rp.opted_in_to_planning = true
          AND NOT (a.accessibility @> ARRAY[need])
      )
      AND NOT EXISTS (
        SELECT 1 FROM resident_profiles rp JOIN buildings b ON b.id = building
        WHERE rp.building_id = building AND rp.opted_in_to_planning = true
          AND ST_Distance(a.location, b.location) > rp.max_walk_minutes * 80
      )
      AND ST_DWithin(a.location, b.location, s.radius_meters)
      AND ST_Covers(
        ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326),
        a.location::geometry
      )
  ) THEN
    RAISE EXCEPTION 'UNVERIFIED_VENUE' USING ERRCODE = 'P0001';
  END IF;
  IF facility IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM facilities f
    WHERE f.id = facility AND f.building_id = building
      AND f.active = true AND f.permission_confirmed = true
      AND f.open_hours IS NOT NULL AND cardinality(f.rules) = 0
      AND public.venue_open_at(
        f.open_hours,
        (p_event->>'startsAt')::timestamptz,
        (p_event->>'endsAt')::timestamptz,
        p_event->>'timezone'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM resident_profiles rp
        CROSS JOIN LATERAL unnest(rp.accessibility_needs) AS need
        WHERE rp.building_id = building AND rp.opted_in_to_planning = true
          AND NOT (f.accessibility @> ARRAY[need])
      )
      AND (f.capacity IS NULL OR f.capacity >= (p_event->>'capacity')::integer)
  ) THEN
    RAISE EXCEPTION 'FACILITY_PERMISSION_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO events (
    id, building_id, agent_run_id, source, title, description, category,
    activity_tags, rationale, expected_attendance, starts_at, ends_at,
    timezone, status, capacity, min_participants, cost_cents, amenity_id,
    facility_id, published_at
  ) VALUES (
    inserted_id, building, run_id, 'agent', p_event->>'title',
    p_event->>'description', p_event->>'category',
    ARRAY(SELECT jsonb_array_elements_text(coalesce(p_event->'activityTags', '[]'::jsonb))),
    p_event->>'rationale', (p_event->>'expectedAttendance')::integer,
    (p_event->>'startsAt')::timestamptz, (p_event->>'endsAt')::timestamptz,
    p_event->>'timezone', 'published', (p_event->>'capacity')::integer,
    (p_event->>'minParticipants')::integer, 0, amenity, facility, now()
  );
  RETURN inserted_id;
END;
$$;

CREATE OR REPLACE VIEW public.worker_buildings WITH (security_barrier = true) AS
  SELECT id, timezone
  FROM buildings
  WHERE active = true;

CREATE OR REPLACE VIEW public.worker_enabled_buildings WITH (security_barrier = true) AS
  SELECT b.id
  FROM buildings b
  JOIN building_settings s ON s.building_id = b.id
  WHERE b.active = true AND s.agent_enabled = true;

CREATE OR REPLACE VIEW public.worker_feedback_targets WITH (security_barrier = true) AS
  SELECT r.building_id, r.event_id, r.user_id
  FROM event_rsvps r
  JOIN events e ON e.id = r.event_id AND e.building_id = r.building_id
  LEFT JOIN event_feedback f ON f.event_id = r.event_id AND f.user_id = r.user_id
  WHERE r.status = 'going' AND e.status = 'completed'
    AND e.ends_at < now() - interval '6 hours' AND f.id IS NULL;

REVOKE ALL ON FUNCTION public.redeem_invite(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rsvp_counts(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_event_rsvp(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_agent_context(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_agent_event(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.venue_open_at(jsonb, timestamptz, timestamptz, text) FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO borough_api, borough_auth, borough_worker, borough_agent;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, sessions, accounts, verifications TO borough_auth;
GRANT EXECUTE ON FUNCTION public.redeem_invite(text, uuid) TO borough_api;
GRANT EXECUTE ON FUNCTION public.rsvp_counts(uuid, uuid) TO borough_api, borough_worker;
GRANT EXECUTE ON FUNCTION public.cancel_event_rsvp(uuid, uuid, uuid) TO borough_api;
GRANT EXECUTE ON FUNCTION public.get_agent_context(uuid) TO borough_agent;
GRANT EXECUTE ON FUNCTION public.publish_agent_event(jsonb) TO borough_agent;
GRANT SELECT ON public.worker_buildings, public.worker_enabled_buildings,
  public.worker_feedback_targets TO borough_worker;

GRANT SELECT ON pilot_areas TO borough_api;
GRANT SELECT ON buildings, building_settings, facilities, memberships, resident_profiles,
  resident_interests, availability_windows, amenities, events, event_rsvps,
  event_feedback, notifications, push_tokens TO borough_api;
GRANT INSERT, UPDATE ON resident_profiles, resident_interests,
  availability_windows, event_rsvps, event_feedback, notifications, push_tokens TO borough_api;
GRANT INSERT ON audit_log TO borough_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO borough_api, borough_auth, borough_worker, borough_agent;

GRANT SELECT ON agent_runs TO borough_agent;
GRANT INSERT, UPDATE ON agent_runs TO borough_agent;
GRANT INSERT ON agent_actions TO borough_agent;
GRANT SELECT ON events, amenities, facilities TO borough_agent;
GRANT SELECT, UPDATE ON events, event_rsvps, notifications, push_tokens TO borough_worker;
GRANT SELECT ON memberships, building_settings TO borough_worker;
GRANT INSERT, UPDATE ON notifications TO borough_worker;
GRANT INSERT ON audit_log TO borough_worker;

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY memberships_self_select ON memberships FOR SELECT TO borough_api
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY memberships_worker_read ON memberships FOR SELECT TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE buildings FORCE ROW LEVEL SECURITY;
CREATE POLICY buildings_member_read ON buildings FOR SELECT TO borough_api
  USING (id = NULLIF(current_setting('app.building_id', true), '')::uuid);
CREATE POLICY buildings_worker_read ON buildings FOR SELECT TO borough_worker
  USING (id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE building_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE building_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY building_settings_member_read ON building_settings FOR SELECT TO borough_api
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);
CREATE POLICY building_settings_worker_read ON building_settings FOR SELECT TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE facilities FORCE ROW LEVEL SECURITY;
CREATE POLICY facilities_member_read ON facilities FOR SELECT TO borough_api
  USING (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND active = true
  );
CREATE POLICY facilities_agent_read ON facilities FOR SELECT TO borough_agent
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE resident_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE resident_profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY resident_profile_self ON resident_profiles FOR ALL TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );

ALTER TABLE resident_interests ENABLE ROW LEVEL SECURITY;
ALTER TABLE resident_interests FORCE ROW LEVEL SECURITY;
CREATE POLICY resident_interest_self ON resident_interests FOR ALL TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );

ALTER TABLE availability_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_windows FORCE ROW LEVEL SECURITY;
CREATE POLICY availability_self ON availability_windows FOR ALL TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );

ALTER TABLE amenities ENABLE ROW LEVEL SECURITY;
ALTER TABLE amenities FORCE ROW LEVEL SECURITY;
CREATE POLICY amenities_verified_member ON amenities FOR SELECT TO borough_api
  USING (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND verification_status = 'verified'
    AND (expires_at IS NULL OR expires_at > now())
  );
CREATE POLICY amenities_agent_verified ON amenities FOR SELECT TO borough_agent
  USING (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND verification_status = 'verified'
    AND (expires_at IS NULL OR expires_at > now())
  );

ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE events FORCE ROW LEVEL SECURITY;
CREATE POLICY events_member_read ON events FOR SELECT TO borough_api
  USING (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND status IN ('published', 'completed', 'cancelled')
  );
CREATE POLICY events_agent_read ON events FOR SELECT TO borough_agent
  USING (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND agent_run_id = NULLIF(current_setting('app.agent_run_id', true), '')::uuid
  );
CREATE POLICY events_agent_insert ON events FOR INSERT TO borough_agent
  WITH CHECK (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND agent_run_id = NULLIF(current_setting('app.agent_run_id', true), '')::uuid
    AND source = 'agent'
  );
CREATE POLICY events_worker_access ON events FOR ALL TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid)
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE event_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_rsvps FORCE ROW LEVEL SECURITY;
CREATE POLICY event_rsvps_self ON event_rsvps FOR ALL TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );
CREATE POLICY event_rsvps_worker_access ON event_rsvps FOR ALL TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid)
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE event_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_feedback FORCE ROW LEVEL SECURITY;
CREATE POLICY event_feedback_self ON event_feedback FOR ALL TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY notifications_self ON notifications FOR ALL TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );
CREATE POLICY notifications_worker_access ON notifications FOR ALL TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid)
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_tokens FORCE ROW LEVEL SECURITY;
CREATE POLICY push_tokens_self ON push_tokens FOR ALL TO borough_api
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );
CREATE POLICY push_tokens_worker_select ON push_tokens FOR SELECT TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);
CREATE POLICY push_tokens_worker_update ON push_tokens FOR UPDATE TO borough_worker
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid)
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY agent_runs_agent_access ON agent_runs FOR ALL TO borough_agent
  USING (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid)
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE agent_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_actions FORCE ROW LEVEL SECURITY;
CREATE POLICY agent_actions_agent_insert ON agent_actions FOR INSERT TO borough_agent
  WITH CHECK (building_id = NULLIF(current_setting('app.building_id', true), '')::uuid);

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_api_insert ON audit_log FOR INSERT TO borough_api
  WITH CHECK (
    actor_type = 'resident'
    AND actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
  );
CREATE POLICY audit_worker_insert ON audit_log FOR INSERT TO borough_worker
  WITH CHECK (actor_type IN ('system', 'agent'));

GRANT CONNECT, CREATE ON DATABASE borough_buddy TO borough_worker;
CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION borough_worker;
GRANT USAGE, CREATE ON SCHEMA pgboss TO borough_worker;
