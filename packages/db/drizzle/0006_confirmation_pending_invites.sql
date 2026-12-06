CREATE OR REPLACE FUNCTION public.notify_pending_event_invitees()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status = 'draft' AND NEW.status = 'published' THEN
    INSERT INTO notifications(id, building_id, user_id, event_id, type, title, body, dedupe_key)
    SELECT gen_random_uuid(), i.building_id, i.user_id, NEW.id, 'published',
      'Your meetup is confirmed, accept to join',
      'Enough neighbors accepted and the gathering is on. Accept your invitation before its deadline if you can join.',
      'confirmed:' || NEW.id::text || ':' || i.user_id::text
    FROM event_invites i
    WHERE i.event_id = NEW.id AND i.building_id = NEW.building_id AND i.status = 'pending'
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_pending_event_invitees() FROM PUBLIC;
CREATE TRIGGER events_notify_pending_invitees
  AFTER UPDATE OF status ON events
  FOR EACH ROW EXECUTE FUNCTION public.notify_pending_event_invitees();
