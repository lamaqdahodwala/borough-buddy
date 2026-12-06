-- Planner data comes from the scoped aggregate function, never base tables.
REVOKE SELECT ON public.events, public.amenities, public.facilities FROM borough_agent;
