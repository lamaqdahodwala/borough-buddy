# AGENTS.md — Borough Buddy

Borough Buddy is an AI event planner for apartment communities. An agent proposes small-group events for a building using building records, consented resident signals, and nearby amenities. Deterministic policy and moderation gate publication. Residents browse, RSVP, attend, and give feedback; the agent learns from outcomes.

> Source of truth for product, architecture, and conventions. Read before changing code. If code and this doc disagree, flag the conflict — don't silently pick one.

**Current state:** greenfield. The repo contains only `README.md`; no app, API, database, or toolchain. Stack and commands below are proposed and should be scaffolded next.

## 1. Non-negotiable rules

- **No PII to the LLM.** The agent sees aggregates only — never names, emails, apartment numbers, exact ages, free-text bios, or raw feedback comments.
- **Deterministic gating.** Events auto-publish only after deterministic policy + moderation pass. Every agent and operator action is audited. The LLM never bypasses policy.
- **No admin in MVP.** No admin role, approval workflow, or admin UI. Pilot operations (seed buildings, pause agent, cancel events, curate amenities) run through audited operator scripts.
- **Minors.** 18+ account holders only; kids exist only as household age bands; family events require a guardian; no kids' PII.
- **No alcohol** at agent-planned events. Events are free, interest-based, open to all eligible residents.
- **Amenity exposure.** Only curator-verified amenities are agent/resident-visible. Raw POPS/Parks Properties/NYC dataset payloads are never sent to the LLM.
- Don't invent product decisions; if a requirement is missing, add it and ask. Keep this file current when architecture, data access, or agent behavior changes.

## 2. Roles

| Role | MVP capabilities |
| --- | --- |
| Resident (18+) | Join via invite, onboard, browse/RSVP, waitlist, feedback, notifications |
| Operator | Seed buildings/facilities, pause agent, cancel events, curate amenities, audit — scripts only, no UI |
| Agent | Read scoped aggregate data; create/update/cancel its own events; publish after policy |

Agent has read on planning inputs and write only to its own event data. It cannot send notifications, read PII, or run arbitrary SQL/HTTP.

## 3. MVP scope

**In:** multi-tenant model (pilot 2–3 buildings); email OTP auth + invite-code membership; onboarding/profile/preferences/consent; event feed/detail/RSVP/waitlist/feedback; auto-publish after policy; weekly agent run; push + in-app notifications; curated NYC amenity discovery with caching; audit trail; basic metrics.

**Out:** chat/DMs, social feed, photos; payments/ticketing; calendar sync; resident-created events/hosts; recurring series; admin role/UI; PMS or facility-booking integrations; multiple buildings per resident; non-English; libraries as amenities; background checks.

**Event lifecycle:** `draft` → `published` (after policy+moderation; notifications sent) → `completed` (after end; feedback requested) → `cancelled` (agent/low RSVP/policy/safety). No `pending_approval` state. RSVP deadline defaults 48h before start; cancel below min group size at deadline; cancellations notify RSVP'd residents; waitlist promotion is FIFO and immediate. Material edits re-run policy.

## 4. Stack

- **Monorepo:** pnpm workspaces + Turborepo; TypeScript strict (no `any` without justification).
- **Mobile:** Expo (managed), React Native, Expo Router; TanStack Query, React Hook Form + Zod; expo-secure-store (auth tokens only); StyleSheet + theme tokens.
- **API:** Node 22 LTS, Fastify, Zod, OpenAPI, Pino (REST).
- **DB:** PostgreSQL 16+, Drizzle ORM, forward-only SQL migrations, RLS.
- **Auth:** Better Auth (email OTP + secure storage).
- **Jobs:** pg-boss (Postgres-backed; no Redis).
- **Agent:** TypeScript DeepAgents SDK (LangChain/LangGraph) + OpenRouter. In-memory FS only; disable shell, code execution, host FS.
- **External:** NYC Open Data + ArcGIS (manually curated); Google Places for cafe/bookstore hours/place IDs only; NWS primary weather, Open-Meteo fallback; Expo Push.
- **Ops:** Pino + Sentry + audit tables; GitHub Actions CI; Vitest/Jest+RNTL/Testcontainers; Render + managed Postgres; EAS.
- **Confirmed defaults:** free pilot (no billing); NYC East Village NTA `MN0303` pilot boundary; English only; Expo push with quiet hours 21:00–08:00, max 3 event pushes/week.

## 5. Repo layout

```
apps/{mobile,api,worker}
packages/{db,shared,agent,config}
docs/{adr,runbooks}
```

- `mobile` Expo resident app; `api` Fastify HTTP; `worker` pg-boss agent runs + lifecycle jobs.
- `db` Drizzle schema/migrations/RLS/seed; `shared` Zod contracts/types/taxonomy/constants; `agent` planner/tools/prompts/policy/evals; `config` shared ESLint/TS/Prettier.

## 6. Data model (tables + invariants)

**Tables:** `pilot_areas`, `buildings`, `building_settings`, `facilities`, `users`, `memberships`, `invite_codes`, `resident_profiles`, `resident_interests`, `availability_windows`, `amenities`, `events`, `event_rsvps`, `event_feedback`, `notifications`, `push_tokens`, `agent_runs`, `agent_actions`, `audit_log`.

**Invariants:**
- Every tenant table has `building_id`; indexes lead with it. IDs are UUIDv7. Timestamps are `timestamptz` UTC; building IANA timezone lives in `buildings.timezone`.
- Events are free (`cost_cents = 0`); `ends_at > starts_at`; `capacity > 0`; `min_participants <= capacity`; **exactly one** location reference (facility | amenity | custom).
- Agent events require `source = 'agent'` and non-null `agent_run_id`. `building_id` is injected server-side; the model cannot choose it.
- RSVP capacity enforced transactionally (`SELECT … FOR UPDATE` or atomic count) to prevent overbooking; waitlist FIFO by `created_at`.
- Feedback only after event end, only for `going` attendees. Comments are operator-only and never sent raw to an LLM.
- One active membership per user (partial unique index on `user_id` where `active`).
- Only `amenities.verification_status = 'verified'` is visible to agent/residents; raw NYC candidates stay `unverified`.

## 7. API + authorization

**Endpoints (v1):** Better Auth at `/api/auth/*`. Resident: `GET /me`; `POST /buildings/join`; `GET /buildings/:id`; `PUT /me/profile`; `GET /buildings/:id/events?status=upcoming|past`; `GET /events/:id`; `POST|DELETE /events/:id/rsvp` (idempotent); `POST /events/:id/feedback`; `GET /me/notifications`, `POST /me/notifications/:id/read`; `POST|DELETE /me/push-tokens`. No admin/approval endpoints in MVP — operator actions are audited scripts.

**Conventions:** auth required except auth/invite-validation; every request resolves `user → active membership → building_id` (never trust client `building_id`); cross-building access returns 404; RFC 7807 `application/problem+json`; `Idempotency-Key` for RSVP and agent runs; cursor pagination; no PII in URLs/logs.

**DB roles:** `app_api` (RLS enforced), `agent_worker` (SELECT on safe views; write events only; no base access to `users`/`resident_profiles`), `operator` (audited scripts), `migrations` (schema owner, not runtime).

**RLS:** profiles/interests/availability self-only; events building-members read published, agent writes only own events in `current_setting('app.building_id')`; rsvps self + aggregates; feedback self-only; amenities verified-only for `app_api`/`agent_worker`.

## 8. Agent design

**Cadence:** weekly per building (Sun 18:00 building-local) + manual trigger; one run/week keyed `building:{id}:week:{isoWeek}`; skip if a run is active.

**Context (aggregates only):** building/settings/facilities/rules; resident signals (marginal interest counts, availability heatmap, household/kids bands, accessibility counts — suppress small-cell cross-tabs); 90-day event history (rates, aggregate ratings, cancel reasons — no comments); verified amenities in boundary/radius open at candidate times; NWS forecast (Open-Meteo fallback); NYC Parks events next 14 days for conflict avoidance.

**Loop:** eligibility (≥5 opted-in active residents + availability) → 2–4 candidate slots → 1–3 proposals (with rationale + expected attendance) → policy validation (revise up to 2×) → create+publish in one transaction per event → record run summary/cost/audit. Next run sees aggregate cancellation reasons only.

**Tools:** read — `get_building_context`, `get_resident_signals`, `get_event_history`, `get_local_events`, `search_amenities`, `get_weather_forecast`; write — `create_event`, `update_event`, `cancel_event` (own events only; re-run policy). Absent: notifications, PII, raw SQL, arbitrary HTTP, file access, code exec, policy bypass. Zod-validated I/O; building scope injected server-side; audit every call.

**Event mix (prompt + policy):** small (8–15), low-barrier, at least one casual event/run; family option when ≥3 households with kids; ≤2 per category/week; no scheduling conflicts; prefer building common areas, off-site only public/verified/within radius; include an icebreaker; never reference individuals.

**Policy engine (pure code, runs on create/update) blocks:** outside quiet hours (08:00–22:00; family ends 20:00); lead time <5d or >30d; capacity over facility/below min/over 20; off-site not verified/public/open/in-boundary; unconfirmed permission; private residence; alcohol/payment/solicitation/political/religious; identity-based exclusion or targeting a resident; minors without guardian; duplicate/similar within 14 days; inaccessible venue with known need; moderation flags (harassment/sexual/hate/violence/spam); missing fields/invalid times/timezone mismatch; missing rationale/expected attendance; over max active events; raw NYC attributes in context. Failures return machine-readable reasons to the model.

**Prompt-injection:** treat resident/amenity/feedback/local-event/operator data as untrusted; delimit and instruct the model to ignore embedded instructions; validate output against schema + policy before any write; log redacted I/O only; test with injection and license-leakage fixtures.

**Evals:** 3 synthetic archetypes (young pros, families, mixed); check schema validity, policy pass, no PII/NYC leakage, diversity, interest alignment, duplicates, cost/latency, injection resistance. Prompt/tool changes require eval results in the PR.

**Oversight:** per-building `agent_enabled` kill switch + global flag; operator pause/cancel/audit; notifications triggered only by deterministic jobs, never the agent directly.

## 9. Jobs, notifications, amenities

**Jobs (pg-boss):** `agent.plan` (weekly+manual), `event.reminder` (24h), `event.rsvp_deadline` (cancel below min, close RSVPs), `event.complete`, `feedback.request` (day after), `waitlist.promote`, `local_events.refresh` (daily), `amenities.refresh`/`amenities.expire` (weekly), `push.receipts`. Rules: idempotency keys, ≤3 retries w/ exponential backoff, dead-letter + alert, no PII in payloads.

**Notifications:** Expo Push per device; types = published/reminder/waitlist/cancellation/feedback; quiet hours 21:00–08:00 (urgent cancellation exempt); ≤3 event pushes/week (digest counts as one); deep links `boroughbuddy://events/:id`; mirror in-app list; never block core flows on push; prune invalid tokens.

**Amenities:** ingest NYC datasets as `unverified` (never agent-visible); operator verifies access/hours/accessibility/rules/capacity/permission/license; refresh never auto-verifies or overwrites verified. Cache TTLs: static NYC 30d, local events 1d, NWS 1h, Google place IDs/hours 30d; serve last cache on source failure (browsing/RSVP never depend on external APIs). Weather: flag outdoor events when precipitation >40% or temp extreme; auto-reschedule is Phase 2.

## 10. Engineering conventions

- Zod schemas at every boundary (API, agent tools, env, forms); infer types. Shared contracts in `packages/shared`.
- Dates: ISO 8601 UTC in DB/API; convert using building timezone at edges (`date-fns-tz`), never device timezone. IDs opaque (UUIDv7).
- Migrations forward-only; review generated SQL; never edit applied migrations; RLS changes need authz tests.
- Errors: typed codes, user-safe messages, no PII/secrets. Logs: structured, `request_id` + `building_id`, hashed user IDs, no PII.
- Tests: unit+integration (API/agent/db), component (mobile), authz matrix + RLS, agent eval for prompt/tool changes.
- Prompts versioned in `packages/agent/prompts`; record `prompt_version` in `agent_runs`; changes need evals.
- Policy engine = pure functions, unit-tested, no LLM calls, prompt-proof.
- Feature flags for risky behavior, default off. Git: Conventional Commits; small PRs noting risk/privacy/agent impact/test plan.

**Definition of done:** acceptance criteria met; tests added; `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; migration/RLS tests if schema changed; agent eval if prompt/tool/policy changed; docs + AGENTS.md updated; no secrets or PII anywhere.

## 11. Commands (planned; create during scaffolding)

```bash
pnpm install
pnpm dev                     # api + worker + mobile
pnpm lint && pnpm typecheck && pnpm test
pnpm db:generate && pnpm db:migrate
pnpm db:seed                 # demo building/residents/amenities
pnpm data:refresh-amenities      # NYC candidates as unverified
pnpm data:refresh-local-events   # NYC Parks events next 14 days
pnpm --filter @boroughbuddy/mobile start
pnpm --filter @boroughbuddy/agent eval
```

## 12. Roadmap

- **Phase 0:** monorepo, CI, env validation, auth, DB schema/RLS, NTA seed, amenity ingestion/curation, API skeleton, mobile shell.
- **Phase 1 (MVP):** onboarding, event feed/detail/RSVP/waitlist, auto-publish after policy, weekly agent v0, notifications, feedback, audit, pilot metrics.
- **Phase 2:** admin oversight UI, weather, recurring series, analytics, prompt tuning, trust & safety tooling.
- **Phase 3:** self-serve onboarding, resident-proposed events, moderated chat, calendar sync, localization, PMS integrations.
