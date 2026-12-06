CREATE FUNCTION public.require_invite_for_rsvp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM event_invites i WHERE i.event_id = NEW.event_id AND i.building_id = NEW.building_id)
    AND NOT EXISTS (
      SELECT 1 FROM event_invites i
      WHERE i.event_id = NEW.event_id AND i.building_id = NEW.building_id
        AND i.user_id = NEW.user_id AND i.status = 'accepted'
    ) THEN
    RAISE EXCEPTION 'RSVP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.require_invite_for_rsvp() FROM PUBLIC;

CREATE TRIGGER event_rsvp_invite_acceptance
  BEFORE INSERT OR UPDATE OF status ON public.event_rsvps
  FOR EACH ROW WHEN (NEW.status IN ('going', 'waitlisted'))
  EXECUTE FUNCTION public.require_invite_for_rsvp();
