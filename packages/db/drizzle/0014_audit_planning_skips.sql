GRANT INSERT ON public.audit_log TO borough_agent;

CREATE POLICY audit_agent_planning_skip ON public.audit_log
  FOR INSERT TO borough_agent WITH CHECK (
    building_id = NULLIF(current_setting('app.building_id', true), '')::uuid
    AND actor_type = 'agent'
    AND actor_id IS NULL
    AND action = 'agent.planning_skipped'
    AND subject_type = 'agent_run'
    AND request_id IS NULL
    AND metadata = '{}'::jsonb
    AND EXISTS (
      SELECT 1 FROM public.agent_runs r
      WHERE r.id = subject_id AND r.building_id = audit_log.building_id
        AND r.status = 'skipped'
    )
  );
