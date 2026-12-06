CREATE OR REPLACE FUNCTION public.exclude_blocked_or_conflicted_invitees()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  event_row events%ROWTYPE;
  replacement_user uuid;
  candidate_is_eligible boolean;
BEGIN
  IF NEW.status <> 'pending' THEN RETURN NEW; END IF;
  SELECT * INTO event_row FROM events WHERE id = NEW.event_id AND building_id = NEW.building_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF (SELECT count(*) FROM event_invites WHERE event_id = NEW.event_id AND status IN ('pending','accepted')) >= event_row.capacity THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM resident_profiles rp
    JOIN memberships m ON m.building_id = rp.building_id AND m.user_id = rp.user_id AND m.active = true
    WHERE rp.building_id = NEW.building_id AND rp.user_id = NEW.user_id
      AND rp.opted_in_to_planning = true AND rp.max_group_size >= event_row.min_participants
      AND NOT EXISTS (SELECT 1 FROM event_invites i WHERE i.event_id = NEW.event_id AND i.user_id = rp.user_id)
      AND EXISTS (SELECT 1 FROM resident_interests ri
        WHERE ri.building_id = rp.building_id AND ri.user_id = rp.user_id
          AND ri.interest = ANY(event_row.activity_tags))
      AND EXISTS (SELECT 1 FROM availability_windows aw
        WHERE aw.building_id = rp.building_id AND aw.user_id = rp.user_id
          AND aw.weekday = extract(dow FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
          AND aw.start_minute <= extract(hour FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer * 60
            + extract(minute FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
          AND aw.end_minute >= extract(hour FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer * 60
            + extract(minute FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer)
      AND CASE WHEN event_row.amenity_id IS NOT NULL THEN EXISTS (
          SELECT 1 FROM amenities a WHERE a.id = event_row.amenity_id AND rp.accessibility_needs <@ a.accessibility)
        WHEN event_row.facility_id IS NOT NULL THEN EXISTS (
          SELECT 1 FROM facilities f WHERE f.id = event_row.facility_id AND rp.accessibility_needs <@ f.accessibility)
        ELSE false END
      AND NOT EXISTS (SELECT 1 FROM resident_blocks b JOIN event_invites i
        ON i.building_id = b.building_id AND i.event_id = NEW.event_id
        AND i.user_id = CASE WHEN b.blocker_user_id = rp.user_id THEN b.blocked_user_id ELSE b.blocker_user_id END
        WHERE b.building_id = NEW.building_id AND (b.blocker_user_id = rp.user_id OR b.blocked_user_id = rp.user_id)
          AND i.user_id <> rp.user_id AND i.status IN ('pending','accepted'))
      AND NOT EXISTS (SELECT 1 FROM event_rsvps r JOIN events e ON e.id = r.event_id
        WHERE r.building_id = NEW.building_id AND r.user_id = rp.user_id AND r.status = 'going'
          AND e.id <> NEW.event_id AND e.status = 'published'
          AND e.starts_at < event_row.ends_at AND e.ends_at > event_row.starts_at)
      AND NOT EXISTS (SELECT 1 FROM event_invites i JOIN events e ON e.id = i.event_id
        WHERE i.building_id = NEW.building_id AND i.user_id = rp.user_id AND i.event_id <> NEW.event_id
          AND i.status = 'accepted' AND e.status = 'draft'
          AND e.starts_at < event_row.ends_at AND e.ends_at > event_row.starts_at)
  ) INTO candidate_is_eligible;

  IF NOT candidate_is_eligible THEN
    SELECT rp.user_id INTO replacement_user
    FROM resident_profiles rp
    JOIN memberships m ON m.building_id = rp.building_id AND m.user_id = rp.user_id AND m.active = true
    WHERE rp.building_id = NEW.building_id AND rp.opted_in_to_planning = true
      AND rp.max_group_size >= event_row.min_participants
      AND NOT EXISTS (SELECT 1 FROM event_invites i WHERE i.event_id = NEW.event_id AND i.user_id = rp.user_id)
      AND EXISTS (SELECT 1 FROM resident_interests ri
        WHERE ri.building_id = rp.building_id AND ri.user_id = rp.user_id
          AND ri.interest = ANY(event_row.activity_tags))
      AND EXISTS (SELECT 1 FROM availability_windows aw
        WHERE aw.building_id = rp.building_id AND aw.user_id = rp.user_id
          AND aw.weekday = extract(dow FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
          AND aw.start_minute <= extract(hour FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer * 60
            + extract(minute FROM (event_row.starts_at AT TIME ZONE event_row.timezone))::integer
          AND aw.end_minute >= extract(hour FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer * 60
            + extract(minute FROM (event_row.ends_at AT TIME ZONE event_row.timezone))::integer)
      AND CASE WHEN event_row.amenity_id IS NOT NULL THEN EXISTS (
          SELECT 1 FROM amenities a WHERE a.id = event_row.amenity_id AND rp.accessibility_needs <@ a.accessibility)
        WHEN event_row.facility_id IS NOT NULL THEN EXISTS (
          SELECT 1 FROM facilities f WHERE f.id = event_row.facility_id AND rp.accessibility_needs <@ f.accessibility)
        ELSE false END
      AND NOT EXISTS (SELECT 1 FROM resident_blocks b JOIN event_invites i
        ON i.building_id = b.building_id AND i.event_id = NEW.event_id
        AND i.user_id = CASE WHEN b.blocker_user_id = rp.user_id THEN b.blocked_user_id ELSE b.blocker_user_id END
        WHERE b.building_id = NEW.building_id AND (b.blocker_user_id = rp.user_id OR b.blocked_user_id = rp.user_id)
          AND i.user_id <> rp.user_id AND i.status IN ('pending','accepted'))
      AND NOT EXISTS (SELECT 1 FROM event_rsvps r JOIN events e ON e.id = r.event_id
        WHERE r.building_id = NEW.building_id AND r.user_id = rp.user_id AND r.status = 'going'
          AND e.id <> NEW.event_id AND e.status = 'published'
          AND e.starts_at < event_row.ends_at AND e.ends_at > event_row.starts_at)
      AND NOT EXISTS (SELECT 1 FROM event_invites i JOIN events e ON e.id = i.event_id
        WHERE i.building_id = NEW.building_id AND i.user_id = rp.user_id AND i.event_id <> NEW.event_id
          AND i.status = 'accepted' AND e.status = 'draft'
          AND e.starts_at < event_row.ends_at AND e.ends_at > event_row.starts_at)
    ORDER BY EXISTS (SELECT 1 FROM event_feedback f
      WHERE f.event_id = event_row.follow_up_event_id AND f.user_id = rp.user_id AND f.would_meet_again = true) DESC,
      md5(NEW.event_id::text || rp.user_id::text)
    LIMIT 1;
    IF replacement_user IS NULL THEN RETURN NULL; END IF;
    NEW.user_id := replacement_user;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.exclude_blocked_or_conflicted_invitees() FROM PUBLIC;
