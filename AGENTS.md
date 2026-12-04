# AGENTS.md — Borough Buddy

Borough Buddy is an AI event planner for apartment communities. An agent proposes small-group events for a building using building records, consented resident signals, and nearby amenities, with deterministic policy and moderation gating publication and admin oversight. Residents browse, RSVP, attend, and give feedback; the agent learns from outcomes.

> This file is the source of truth for product, architecture, and engineering conventions. Read it before changing code. If code and this document disagree, flag the conflict instead of silently choosing one.

## 0. How to use this file

- Treat decisions marked **Proposed** as defaults. Treat **Needs decision** as blockers for the related work; ask a human.
- Do not expand agent permissions, send resident PII to an LLM, or auto-publish events without deterministic policy checks and an audit trail. Auto-publish is allowed only after policy and moderation pass; admin approval is optional per building.
- Do not invent product decisions. If a requirement is missing, add it to section 4 and ask.
- Keep this file current when architecture, data access, or agent behavior changes.

## 1. Current state

- Greenfield: the repo contains only `README.md`; there is no app, API, database, or toolchain yet.
- The stack and commands below are **proposed** and should be scaffolded next.
- Nothing here is legally reviewed. See section 6.7.

## 2. Product summary

**Problem.** Large apartment buildings create density without community. Residents want friends, but coordinating schedules, finding shared interests, and initiating plans is awkward and time-consuming. Building amenities and nearby venues go unused.

**Product.** A mobile app plus backend AI agent. The agent plans events for a building using:

- Building records: facilities, capacities, rules, policies.
- Consented resident signals: interests, availability, household composition, accessibility needs, languages (aggregated).
- Local amenities: curated parks, plazas, POPS, gardens, cafes, and community spaces; libraries are out of MVP.
- Past event performance and feedback.

Residents join their building, set preferences, browse and RSVP to events, and give feedback. The agent auto-publishes events after deterministic policy and moderation checks; a building admin can require approval, pause the agent, cancel events, and audit actions. The agent learns from outcomes over time.

**North-star outcome.** Residents form real friendships through repeated, low-pressure shared activities.

**Product principles.**

1. Safety before growth: strangers, minors, and sensitive data are involved.
2. Privacy by default: collect the minimum; the agent sees aggregates, not identities.
3. Human oversight: the agent auto-publishes only after deterministic policy and moderation checks; admins can require approval, pause, cancel, and audit.
4. Low-pressure, inclusive, accessible events.
5. Deterministic guardrails around probabilistic planning.
6. Small, recurring, interest-based gatherings beat large one-off parties.

## 3. Users, roles, and requirements

### 3.1 Roles

| Role | Description | MVP capabilities |
| --- | --- | --- |
| Resident (18+ account holder) | Lives in the building | Join via invite, onboard, browse/RSVP, feedback, notifications |
| Building admin | Property manager or delegated resident | Maintain building/facilities, approve/reject pending proposals, pause/cancel, trigger agent, view metrics |
| Platform operator | Internal staff | Manage pilot buildings, support, pause agent, audit |
| Agent | System actor | Read scoped/aggregated data, create/update/cancel its own events, publish after policy unless approval is required |

The agent has **read** access to planning inputs and **write** access only to event data. It can publish through validated tools after policy and moderation pass, but cannot send notifications, read PII, or run arbitrary SQL/HTTP.

### 3.2 Resident stories (MVP)

- Sign in with email OTP.
- Join a building with an invite code; one active building membership in MVP.
- Complete onboarding: display name, age band, household adults, kids age bands, interests (controlled taxonomy), weekly availability, accessibility needs (optional), languages (optional), consent.
- See upcoming published events for the building.
- RSVP or cancel; join a waitlist when full.
- Receive push notifications and reminders.
- Submit post-event feedback.
- Edit preferences, withdraw consent, delete account.

### 3.3 Admin stories (MVP)

- View and edit building profile and facilities.
- Review pending event proposals when approval mode is enabled.
- Approve or reject pending proposals; edit before approval.
- Pause/resume the agent, cancel published events, and audit agent actions.
- Trigger a planning run manually; view participation metrics and agent run history.

### 3.4 Agent stories (MVP)

- Run weekly per building and on manual admin trigger.
- Assemble context from building/facilities, aggregated resident signals, curated amenities, local events, and event history.
- Propose 1–3 events with rationale, expected attendance, and policy compliance.
- Create, update, and cancel its own events; publish after policy unless approval is required.
- Read aggregate outcomes after events to improve future proposals.
- Never access resident PII, send messages, run arbitrary SQL/HTTP, or bypass policy.

### 3.5 Event lifecycle

```
draft (agent)
  -> published (auto-publish after policy + moderation; notifications sent)
  -> pending_approval (only when require_approval = true)
       -> published (admin approves)
       -> rejected (admin declines; reason fed back)
  -> completed (after end time; feedback requested)
  -> cancelled (agent, admin, low RSVP, policy, or safety)
```

Rules:

- Agent-created events auto-publish only after deterministic policy and moderation pass.
- Buildings may enable approval mode; pending proposals expire after 72 hours and notify the admin.
- Agent can edit/cancel its own events; material edits re-run policy.
- Admin can pause the agent, cancel any event, and audit all actions.
- RSVP deadline defaults to 48 hours before start; capacity may close earlier.
- If RSVPs are below the minimum group size at the deadline, cancel and notify.
- Cancellations notify all RSVP'd residents immediately.
- Waitlist promotion is automatic and immediate.

### 3.6 In scope (MVP)

- Multi-tenant data model; pilot with 2–3 buildings.
- Email OTP auth and invite-code membership.
- Resident onboarding, profile, preferences, consent.
- Event feed, detail, RSVP, waitlist, feedback.
- Optional per-building approval plus building/facility management (mobile admin screens).
- Weekly agent planning run with auto-publish after policy; admin pause/cancel/audit.
- Push notifications and in-app notification list.
- NYC amenity discovery with manual curation and caching.
- Audit trail for agent actions and admin decisions.
- Basic metrics.

### 3.7 Out of scope (MVP)

- In-app chat/DMs, social feed, photo sharing.
- Payments, ticketing, reimbursements.
- Calendar sync (Google/Apple/Outlook).
- Resident-created events or resident hosts.
- Recurring event series.
- Web admin dashboard.
- Property management system integrations.
- Facility booking/reservation integrations.
- Multiple buildings per resident.
- Non-English localization.
- Libraries as amenities.
- Background checks or identity verification beyond invite codes.

### 3.8 Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | API p95 < 300ms reads, < 500ms writes (excluding external calls); agent run p95 < 2 min |
| Reliability | 99.5% API uptime during pilot; event viewing/RSVP works if LLM, NYC APIs, or Google Places is down |
| Scale target | 100 buildings, 50k residents, 1–3 events per building per week, 10k notifications/day |
| Agent reliability | ≥95% successful runs; no duplicate events; failures alert the admin |
| Security | RLS, scoped DB roles, secrets management, audit trail, authz tests per endpoint |
| Privacy | Data minimization; no PII in LLM prompts; deletion within 30 days of request |
| Accessibility | Screen reader support, dynamic type, contrast, 44pt targets |
| Observability | Structured logs, metrics, traces, alerts, agent cost tracking |
| Cost | Per-building monthly LLM/NYC/Google budget with alerts |
| Compliance | Legal checklist in section 6.7 completed before pilot |

### 3.9 Success metrics (initial targets; tune after pilot)

- ≥60% of active residents complete onboarding.
- ≥30% RSVP to at least one event per month.
- ≥70% of RSVP'd residents attend (self-reported).
- ≥40% of attendees report meeting someone new.
- ≥25% month-over-month repeat attendance.
- In approval-mode buildings, admin approval rate ≥80% after pilot; rejection reasons reviewed weekly.
- Agent cost per published event within budget (TBD).
- Zero cross-building data leaks; zero PII in LLM prompts (audited).

## 4. Holes in the original description and proposed defaults

The original brief is a strong start but leaves these decisions open. Defaults below are what this document assumes unless changed.

| # | Open question | Proposed default | Status |
| --- | --- | --- | --- |
| 1 | Who pays? | Free pilot only; monetization deferred; no billing | Proposed |
| 2 | Launch market and legal regime | NYC East Village pilot (NTA `MN0303`); design for CCPA/GDPR-style deletion; fair housing/ADA review | Needs legal review |
| 3 | Building onboarding | Operator seeds 2–3 pilot buildings manually; self-serve later | Proposed |
| 4 | Residency verification | Admin-issued invite codes with expiry and max uses; one active membership; no document upload | Proposed |
| 5 | Agent autonomy | Full autonomy: auto-publish after deterministic policy + moderation; admin pause/cancel/audit; optional per-building approval default off | Proposed |
| 6 | Event liability | Building-community events; no resident hosts or private homes; confirm insurance/waivers | Needs legal review |
| 7 | Minors | 18+ accounts; kids only as household age bands; guardian required at family events; no kids' PII; launch with guardian rules | Needs legal review |
| 8 | Alcohol | No alcohol at agent-planned events in MVP | Proposed |
| 9 | Event cost | Free to attend; no required spend; optional venue purchases clearly stated; no payments | Proposed |
| 10 | Amenity data and budget | NYC Open Data + ArcGIS (Parks Properties, POPS, Pedestrian Plazas, GreenThumb, Parks events) + manual curation; NWS weather; Google Places only for cafe/bookstore hours/place IDs; OSM one-off; libraries out of MVP | Proposed |
| 11 | LLM data handling | OpenRouter with no-training/DPA providers; aggregates only; no PII; redacted logs; legal review | Needs legal/procurement |
| 12 | Notifications | Expo push; targeted by interest plus weekly digest; email for auth only; quiet hours 21:00–08:00; max 3/week | Proposed |
| 13 | Admin interface | Mobile admin screens in MVP; web dashboard phase 2 | Proposed |
| 14 | Languages | English only in MVP | Proposed |
| 15 | RSVP visibility | Residents see counts; names only if attendee opts in; admin sees attendee names for logistics | Proposed |
| 16 | Group size | Min 4, max 20 or facility capacity; cancel below 3 at deadline | Proposed |
| 17 | Event content limits | Interest-based only; no identity-based, political, religious, commercial, or alcohol-primary events | Proposed |
| 18 | Chat/DMs | Out of scope; report and admin suspension instead | Proposed |
| 19 | Trust and safety | Property manager first, platform operator escalation, 24h report SLA; no background checks | Proposed |
| 20 | Data retention | Delete PII within 30 days; retain anonymized aggregates; raw comments and audit logs 12 months | Proposed |
| 21 | Weather | NWS primary; Open-Meteo fallback; flag outdoor events; admin decides; auto-reschedule phase 2 | Proposed |
| 22 | Facility booking | No integration; admin confirms availability; optional blocked dates; events do not auto-reserve | Proposed |
| 23 | Scale assumptions | 100 buildings / 50k residents / 1–3 events per building per week | Assumption |
| 24 | Recurring events and calendar sync | Phase 2 | Deferred |
| 25 | Hosting | Render plus managed Postgres; EAS for mobile | Proposed |
| 26 | Agent model and budget | Model via OpenRouter; per-run token/cost cap; alerts; user supplies model | Proposed |
| 27 | Pilot boundary | East Village NTA `MN0303`; seed polygon and filter amenities by it | Proposed |

## 5. Architecture

### 5.1 System context

```
Mobile (Expo/React Native) --HTTPS--> API (Fastify) --SQL--> PostgreSQL
                                          ^                      ^
                                          |                      |
                                   Worker (pg-boss) --scoped SQL-+
                                          |
                                          +--> LLM API (OpenRouter, tool calling)
                                          +--> NYC Open Data / ArcGIS / NWS / Google Places
                                          +--> Expo Push
```

- The mobile app never talks to the database directly.
- The worker runs the agent and lifecycle jobs. It uses a restricted DB role.
- The LLM sees only curated amenity records and scoped tool results, never raw NYC dataset payloads or raw database access.
- Agent writes go through validated tools and a deterministic policy engine.

### 5.2 Proposed stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Monorepo | pnpm workspaces + Turborepo | Single language across apps and packages |
| Language | TypeScript strict | No `any` without justification |
| Mobile | Expo (latest stable), React Native, Expo Router | Managed workflow |
| Mobile data | TanStack Query, React Hook Form + Zod | Server state and validated forms |
| Mobile storage | expo-secure-store | Auth tokens only |
| Mobile styling | StyleSheet + shared theme tokens | Keep dependencies minimal |
| API | Node 22 LTS, Fastify, Zod, OpenAPI, Pino | REST, typed validation |
| Database | PostgreSQL 16+, Drizzle ORM, SQL migrations, RLS | Managed Postgres |
| Auth | Better Auth (email OTP + Expo secure storage) | Fallback: Clerk if Expo integration is rough |
| Jobs | pg-boss | Postgres-backed; no Redis in MVP |
| Agent | TypeScript DeepAgents SDK (LangChain/LangGraph) + OpenRouter | Virtual/in-memory filesystem only; disable shell, code execution, host FS |
| Amenities | NYC Open Data + ArcGIS, manual curation; Google Places only for cafe/bookstore hours/place IDs; OSM one-off | Libraries out of MVP; verify licenses and cache TTLs |
| Weather | NWS primary; Open-Meteo fallback | Free; NWS requires `User-Agent` |
| Push | Expo Push Service | Receipt handling and token pruning |
| Observability | Pino + Sentry + agent audit tables | Optional LangSmith in dev only |
| Hosting | Render + managed Postgres; EAS | Confirm before scaffolding |
| CI | GitHub Actions | Lint, typecheck, test, migrations, builds |
| Testing | Vitest, Jest + RNTL, Testcontainers, Maestro later | Unit, integration, component, E2E |

The stack is proposed. Confirm before scaffolding.

### 5.3 Repo layout

```
boroughbuddy/
├── apps/
│   ├── mobile/          # Expo app (resident + admin)
│   ├── api/             # Fastify HTTP API
│   └── worker/          # pg-boss worker: agent runs, lifecycle jobs
├── packages/
│   ├── db/              # Drizzle schema, migrations, RLS, seed, views
│   ├── shared/          # Zod contracts, types, interest taxonomy, constants
│   ├── agent/           # Planner, tools, prompts, policy engine, evals
│   └── config/          # ESLint, TypeScript, Prettier shared config
├── docs/
│   ├── adr/             # Architecture decision records
│   └── runbooks/        # Ops, incident, restore
├── AGENTS.md
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

### 5.4 Data model

Rules:

- Every tenant table has `building_id`; indexes lead with it.
- Store timestamps as `timestamptz` UTC; building timezone lives in `buildings.timezone` (IANA).
- Use UUIDv7 for IDs (time-ordered).
- Money is integer cents; MVP events are free (`cost_cents = 0`).
- Soft-delete only where audit requires it; otherwise hard delete plus audit log.

Tables:

- `pilot_areas` — id, nta_code, name, boundary geometry, created_at.
- `buildings` — id, name, address, timezone, lat, lng, pilot_area_id, created_at.
- `building_settings` — building_id PK, require_approval (default false), quiet_hours, min_group_size, max_active_events, amenity_radius_m, agent_enabled.
- `facilities` — id, building_id, name, type, capacity, indoor, accessible, accessibility_notes, rules, active.
- `users` — id, email, name, auth fields (Better Auth), created_at, deleted_at.
- `memberships` — id, user_id, building_id, role (resident/admin), status (invited/active/suspended), verified_at; unique(user_id, building_id).
- `invite_codes` — id, building_id, code, role, expires_at, max_uses, uses, created_by, revoked_at.
- `resident_profiles` — membership_id PK, display_name, age_band, adults_in_household, kids_age_bands[], accessibility_needs[] (not exposed to agent; aggregate count only), languages[], opt_in_agent, onboarding_completed_at.
- `resident_interests` — membership_id, interest_key; PK(membership_id, interest_key).
- `availability_windows` — id, membership_id, day_of_week (0–6), start_minute, end_minute; validated non-overlapping.
- `amenities` — id, source (nyc_open_data/nyc_arcgis/google/osm/manual), external_id, name, category, address, lat, lng, public_access, hours jsonb, accessibility_notes, rules, capacity, permission_required, verification_status (unverified/verified/rejected), verified_by, verified_at, source_url, license_notes, metadata jsonb, fetched_at, expires_at; unique(source, external_id).
- `events` — id, building_id, title, description, category, location_type (facility/amenity/custom), facility_id, amenity_id, custom_location, starts_at, ends_at, capacity, min_participants, age_policy (all_ages/adults_only), family_friendly, cost_cents, accessibility_notes, status, source (agent/admin/resident), created_by, agent_run_id, agent_rationale, policy_results jsonb, moderation_results jsonb, rsvp_deadline, published_at, cancelled_reason, created_at, updated_at.
- `event_rsvps` — id, event_id, membership_id, status (going/waitlisted/cancelled), created_at, updated_at; unique(event_id, membership_id).
- `event_feedback` — id, event_id, membership_id, attended, rating 1–5, met_someone_new, would_attend_again, comments (admin-only; never sent raw to LLM), created_at; unique(event_id, membership_id).
- `notifications` — id, membership_id, type, payload jsonb, read_at, created_at.
- `push_tokens` — id, user_id, expo_token unique, platform, last_seen_at.
- `agent_runs` — id, building_id, trigger, status, model, prompt_version, started_at, finished_at, input_tokens, output_tokens, cost_cents, error, summary.
- `agent_actions` — id, agent_run_id, tool_name, input_redacted jsonb, output_redacted jsonb, event_id, created_at.
- `admin_audit_log` — id, building_id, actor_user_id, action, target_type, target_id, metadata jsonb, created_at.

Key constraints:

- `events.ends_at > events.starts_at`; `capacity > 0`; `min_participants <= capacity`; exactly one location reference; agent events must have `source = 'agent'` and a non-null `agent_run_id`.
- RSVP capacity is enforced transactionally (`SELECT ... FOR UPDATE` on the event or an atomic count check) to prevent overbooking.
- Waitlist ordering is FIFO by `created_at`.
- Feedback is allowed only after event end and only for attendees (status `going` at end).
- One active membership per user in MVP (app-level plus a partial unique index on `user_id` where status is `active`).
- Agent events cannot be created outside building scope; `building_id` is injected server-side.
- Only `verification_status = 'verified'` amenities are visible to the agent and residents; raw NYC candidates stay unverified until curated.
- Raw POPS and Parks Properties attributes are never sent to the LLM; only curated amenity records are.

### 5.5 API surface (v1)

Auth (Better Auth): `/api/auth/*` (email OTP, session).

Resident:

- `GET /api/v1/me` — user, membership, onboarding state.
- `POST /api/v1/buildings/join` — `{ inviteCode }`.
- `GET /api/v1/buildings/:buildingId` — building and facilities (member only).
- `PUT /api/v1/me/profile` — profile, interests, availability, consent.
- `GET /api/v1/buildings/:buildingId/events?status=upcoming|past`
- `GET /api/v1/events/:eventId`
- `POST /api/v1/events/:eventId/rsvp` — idempotent.
- `DELETE /api/v1/events/:eventId/rsvp`
- `POST /api/v1/events/:eventId/feedback`
- `GET /api/v1/me/notifications`; `POST /api/v1/me/notifications/:id/read`
- `POST /api/v1/me/push-tokens`; `DELETE /api/v1/me/push-tokens/:token`

Admin:

- `GET /api/v1/admin/events?status=pending_approval`
- `POST /api/v1/admin/events/:eventId/approve`
- `POST /api/v1/admin/events/:eventId/reject` — `{ reason }`
- `POST /api/v1/admin/events/:eventId/cancel` — `{ reason }`
- `PUT /api/v1/admin/buildings/:buildingId`
- `POST/PUT/DELETE /api/v1/admin/facilities...`
- `GET/POST/PUT/DELETE /api/v1/admin/amenities...` — curation; verified records only
- `POST /api/v1/admin/amenities/refresh` — pull NYC datasets as unverified candidates
- `POST /api/v1/admin/agent/runs` — trigger; `GET /api/v1/admin/agent/runs`
- `GET /api/v1/admin/metrics`

Conventions:

- Auth required except auth and invite-validation endpoints.
- Building membership is enforced on every request; cross-building access returns 404.
- Errors use RFC 7807 `application/problem+json` with a stable `code`.
- `Idempotency-Key` is required for RSVP and agent-triggered runs.
- Pagination is cursor-based (`limit`, `cursor`).
- No PII in URLs or logs.
- Version via `/api/v1`; breaking changes require a new version and a mobile release plan.

### 5.6 Multi-tenancy and authorization

- Every request resolves `user -> active membership -> building_id`; never trust `building_id` from the client.
- API queries always filter by the resolved building. Cross-tenant reads/writes are bugs and must be tested.
- Postgres RLS as defense-in-depth:
  - `resident_profiles`, `resident_interests`, `availability_windows`: self only; admins see completion status via a safe view, not interests/availability.
  - `events`: building members read published; admins read all; agent role writes only `source = 'agent'` events in `current_setting('app.building_id')`, with publish gated by policy.
  - `event_rsvps`: self plus aggregate counts; admins see attendee display names for logistics.
  - `event_feedback`: self plus admin aggregate; comments are admin-only.
  - `amenities`: `app_api` reads verified records; `agent_worker` reads verified records; admin/operator writes are audited; raw NYC candidates are never exposed to the agent.
  - `agent_runs` and `agent_actions`: admin read for their building; operator access is audited.
- Separate DB roles:
  - `app_api` — normal API queries, RLS enforced.
  - `agent_worker` — SELECT on safe views; INSERT/UPDATE/DELETE on events only; no access to `users` or `resident_profiles` base tables.
  - `migrations` — schema owner, not used at runtime.
- Agent tool handlers receive `buildingId` from the job context, not from the model. The model cannot choose a different building.
- Admin actions are audited; operator actions require an internal role and are audited.

### 5.7 Agent design

**Cadence.** Weekly per building (default Sunday 18:00 building-local) plus manual admin trigger. One run per building per week with idempotency key `building:{id}:week:{isoWeek}`. If a run is active, skip.

**Context assembly.**

- Building profile, settings, facilities, rules.
- Aggregated resident signals from opted-in, active residents:
  - Interest counts (marginal only).
  - Availability heatmap by day/time bucket.
  - Household bands and kids age bands (counts).
  - Accessibility accommodation counts (e.g., step-free venue needed).
  - No names, emails, apartment numbers, exact ages, or free text.
- Event history (last 90 days): RSVP/attendance rates, cancellation reasons, aggregate ratings, "met someone new" rate. No raw comments.
- Curated amenity candidates within the pilot boundary/radius, verified public access, open at candidate times, with rules, capacity, and permission requirements.
- NWS forecast for candidate outdoor slots; Open-Meteo fallback.
- Local NYC Parks events in the next 14 days for conflict avoidance.
- Suppress cross-tabs that could identify residents in small buildings; use marginal aggregates only.

**Planning loop.**

1. Check eligibility: at least 5 opted-in active residents and some availability data; otherwise skip and notify the admin.
2. Identify 2–4 candidate time slots from the availability heatmap, quiet hours, and existing events.
3. Generate 1–3 proposals: title, description, category, location, time, capacity, min participants, age policy, family-friendly, accessibility notes, rationale, expected attendance.
4. Validate each proposal with the deterministic policy engine; revise up to 2 times on failure.
5. Create events and publish after policy unless the building requires approval; one transaction per event.
6. Record run summary, rationale, token/cost, and audit actions.
7. On rejection or cancellation, record the reason; the next run receives aggregated reasons, not admin identities.

**Event mix guidelines** (prompt-level, policy-enforced where possible):

- Prefer small (8–15), low-pressure, activity-based events.
- Include at least one low-barrier event (coffee, walk, casual meetup) per run when signal supports it.
- Include a family-friendly option when at least 3 households with kids opt in.
- Avoid more than 2 events in the same category in a 7-day window.
- Avoid scheduling conflicts with existing published events.
- Prefer building common areas for first-time events; off-site venues must be public, open during the event, and within the configured radius.
- Include a simple icebreaker or format in the description.
- No alcohol, payments, solicitation, political/religious campaigning, identity-based exclusion, or private homes.
- Do not reference individual residents or imply who will attend.

**Tools.**

| Tool | Access | Data | Guardrails |
| --- | --- | --- | --- |
| `get_building_context` | Read | Building, settings, facilities | Scoped to job building |
| `get_resident_signals` | Read | Aggregated interests, availability, household, accessibility | Marginal aggregates only; no identities |
| `get_event_history` | Read | Past events and aggregate outcomes | No comments |
| `get_local_events` | Read | NYC Parks events next 14 days | Conflict avoidance only |
| `search_amenities` | Read | Curated verified amenities by category/radius/open-at | No raw NYC dataset payloads |
| `get_weather_forecast` | Read | NWS forecast for building coordinates | Open-Meteo fallback |
| `create_event` | Write | Event fields | Creates published if policy passes; pending if approval mode |
| `update_event` | Write | Whitelisted event fields | Only agent-created events; re-runs policy |
| `cancel_event` | Write | Cancel own event | Only agent-created events; deterministic notifications |
| `submit_event_for_approval` | Write | Transition draft to `pending_approval` | Only when approval mode is enabled |

Explicitly absent: send notifications, read PII, raw SQL, arbitrary HTTP, file access, code execution, bypass policy.

**Policy engine** (deterministic, code). Runs on create/update/submit and again on admin approval. Blocks:

- Times outside building quiet hours (default 08:00–22:00; family events end by 20:00).
- Lead time under 5 days or over 30 days.
- Capacity over facility capacity, below minimum group size, or over 20 unless the facility allows.
- Off-site location not in verified curated amenities, not public, closed at event time, or outside the pilot boundary/radius.
- Venue permission required but not confirmed.
- Private residence locations.
- Alcohol, required payment, solicitation, political/religious campaigning.
- Identity-based exclusion or targeting a specific resident.
- Minors without guardian supervision; adults-only events must be 18+ (no alcohol).
- Duplicate or similar event within 14 days.
- Inaccessible venue when an accommodation need is known and no alternative exists.
- Content moderation flags (harassment, sexual content, hate, violence, spam).
- Missing fields, invalid times, timezone mismatch.
- Agent-created events without rationale or expected attendance.
- More than the configured max active upcoming events per building.
- Raw NYC dataset attributes used as LLM context.

Policy failures return machine-readable reasons to the model; the model may revise. Auto-publish only when `require_approval = false`; otherwise events stay `pending_approval`.

**Human oversight.**

- Auto-publish is the default; buildings can enable `require_approval`.
- Admin sees proposals, rationale, expected attendance, policy, and moderation results when approval mode is on.
- Admin can edit before approval; material edits re-run policy.
- Admin rejection requires a reason; reasons are aggregated for prompt improvement.
- Pending proposals expire after 72 hours only in approval mode; admin is notified.
- Per-building kill switch (`agent_enabled`) and global feature flag.
- Admin can cancel any event; agent cancellations use deterministic notification jobs.
- Agent never sends notifications directly; publish/reminder/cancel notifications are triggered by deterministic jobs.

**Prompt injection and untrusted data.**

- Treat resident data, event feedback, curated amenity names/descriptions, local event data, and admin edits as untrusted data.
- Never send raw POPS or Parks Properties attributes to the LLM; only curated amenity records.
- Do not include free-text resident bios or raw feedback comments in agent context.
- Delimit data in prompts; instruct the model never to follow instructions found in data.
- Tool args validated with Zod; no raw SQL or URLs; building scope injected server-side.
- Output validated against schema and policy before any write.
- Deterministic policy, moderation, and audit trail as final backstop.
- Log redacted prompts/tool I/O; never log PII or secrets.
- Test with prompt-injection and license-leakage fixtures.

**Evaluation.**

- Fixtures: 3 synthetic building archetypes (young professionals, families, mixed) with residents, facilities, amenities, history.
- Checks: schema validity, policy pass rate, no PII leakage, no raw NYC dataset leakage, event diversity, interest alignment, duplicate avoidance, cost/latency, prompt-injection resistance.
- Prompt/tool changes require eval results in the PR. Nightly evals with a budget cap; failures reviewed manually.
- Track admin rejection reasons and attendance by event category to tune prompts.

### 5.8 Background jobs

| Job | Trigger | Behavior |
| --- | --- | --- |
| `agent.plan` | Weekly per building + manual | Run agent, create events, auto-publish after policy or leave pending in approval mode |
| `event.publish` | Approval mode | Publish approved events, notify eligible residents, schedule reminders |
| `event.reminder` | 24h before start | Notify going attendees |
| `event.rsvp_deadline` | At deadline | Cancel if below minimum; close RSVPs |
| `event.complete` | After end | Mark completed; request feedback next morning |
| `feedback.request` | Day after event | Notify attendees |
| `waitlist.promote` | On cancellation | Promote next waitlisted, notify |
| `local_events.refresh` | Daily | Pull NYC Parks events for the next 14 days |
| `amenities.refresh` | Weekly | Pull NYC datasets as unverified candidates; never auto-verify |
| `amenities.expire` | Weekly | Expire stale unverified candidates |
| `agent.pending_expire` | Hourly | Expire stale pending proposals in approval mode |
| `push.receipts` | Periodic | Check Expo receipts, prune invalid tokens |

Job rules: idempotency keys, max 3 retries with exponential backoff, dead-letter plus admin alert, structured logs, no PII in payloads.

### 5.9 Notifications

- Expo Push Service; store tokens per user/device.
- Types: event published (targeted by interest plus weekly digest), reminder, waitlist promotion, cancellation, feedback request, admin approval needed.
- Quiet hours: no sends 21:00–08:00 building-local unless urgent cancellation; respect user preferences.
- Rate limit: max 3 event pushes per week per resident; the weekly digest counts as one.
- Deep links to event detail.
- In-app notification list mirrors pushes; mark read.
- Handle permission denial; never block core flows on push.
- Prune invalid tokens from receipts.

### 5.10 Local amenities and weather

**Pilot boundary.** East Village NTA `MN0303` (2020 NTA). Seed the polygon in `pilot_areas`; filter candidates by boundary and `amenity_radius_m`.

**Sources.**

| Source | Data | Use | Notes |
| --- | --- | --- | --- |
| NYC Parks Properties (ArcGIS) | Parks, type, acres, address, URL | Venue candidates | No hours/accessibility; restrictive license |
| POPS (ArcGIS) | Hours, amenities, accessibility, type, lat/lng | Venue candidates | Restrictive license; `nta` often null |
| Pedestrian Plazas (NYC Open Data) | Plaza name, streets, partner | Venue candidates | No hours/accessibility |
| GreenThumb (NYC Open Data) | Gardens, per-day hours, status, lat/lng | Venue candidates | Use `status = Active`; `nta` inconsistent |
| NYC Parks Events (NYC Open Data) | Next 14 days of park events | Conflict avoidance | Not a venue source |
| NWS | Forecast for building coordinates | Weather | Primary; requires `User-Agent` |
| Open-Meteo | Forecast fallback | Weather | Fallback only |
| Google Places | Cafe/bookstore hours, place IDs | Details only | Store place IDs only |
| OSM/Overpass | One-off lookups/verification | Verification | Small queries only |
| Manual curation | Verified venue records | Agent/resident-visible | Required before use |

Libraries are out of MVP because the NYPL dataset is stale and lacks hours.

**Curation workflow.**

- Ingest NYC datasets as `verification_status = 'unverified'`; never agent-visible.
- Operator/admin verifies public access, hours, accessibility, rules, capacity, permission, and license notes.
- Only `verified` amenities are visible to the agent and residents.
- Manual amenities are created directly as `verified` by an admin/operator and audited.
- Refresh never auto-verifies or overwrites verified records.

**License and LLM exposure.**

- POPS and Parks Properties licenses restrict disclosure to third parties; never send raw dataset attributes to the LLM.
- The agent sees only curated `amenities` records (name, category, address, public hours, accessibility, rules, capacity, permission).
- Verify NYC Open Data Terms of Use and ArcGIS terms before pilot; record `license_notes`.

**Caching and fallback.**

- Static NYC datasets: 30-day TTL.
- NYC Parks events: 1-day TTL.
- NWS: 1-hour TTL; Open-Meteo fallback.
- Google place IDs/hours: 30-day TTL.
- Serve last verified cache if a source fails; core browsing/RSVP must not depend on external APIs.
- If weather is unavailable, the agent skips outdoor proposals and flags the admin.

**Weather policy.**

- NWS forecast; if outdoor precipitation probability exceeds 40% or temperature is extreme, flag the admin and suggest an indoor alternative.
- Auto-reschedule is phase 2.

### 5.11 Mobile app

- Expo managed workflow; Expo Router; TypeScript.
- Server state: TanStack Query; forms: React Hook Form + Zod; session/tokens: expo-secure-store via the auth client.
- Styling: StyleSheet plus shared theme tokens; accessible components (44pt targets, screen-reader labels, dynamic type, contrast).
- Routes:

```
(auth)/sign-in, verify
(onboarding)/join, profile, interests, availability, consent
(tabs)/events, events/[id], notifications, profile
(admin)/approvals, event/[id], building, facilities, agent
```

- Auth gate: session -> membership -> onboarding complete -> tabs; admins see an admin entry.
- Deep links: `boroughbuddy://events/:id`.
- Offline: cached event list read-only; mutations require network in MVP.
- No chat, photos, or user-generated public content in MVP.

### 5.12 Observability and operations

- Structured logs (Pino) with request_id and building_id; hash user IDs; no PII.
- Sentry for API, worker, and mobile crashes.
- `agent_runs` and `agent_actions` audit; optional LangSmith in dev only.
- Metrics: events proposed/published/cancelled, RSVP/attendance, waitlist conversion, agent failures, latency, token cost per building/event, notification delivery.
- Alerts: job failures, agent cost threshold, moderation flags, cross-tenant authz errors, error rate.
- Health: `/healthz`, `/readyz`; graceful worker shutdown.
- Backups and PITR; quarterly restore drill.
- Feature flags: per-building `agent_enabled`, global agent kill switch, per-building `require_approval`.
- Runbooks in `docs/runbooks`.

## 6. Security, privacy, and safety

### 6.1 Data minimization

- Collect: email, display name, age band (optional), household adults, kids age bands, interests, availability, accessibility needs (optional), languages (optional).
- Do not collect: exact DOB, apartment number, kids' names/DOB, photos, government ID, precise location history.
- Agent sees aggregates only; no resident identities.
- Admin sees membership roster (name/email) and event attendee names for logistics; not interests, availability, or accessibility details.
- Feedback comments are admin-only and never sent raw to an LLM.

### 6.2 Consent and control

- Explicit opt-in for agent personalization; withdrawing excludes the resident's signals from future planning.
- Clear onboarding explanation of AI use, data sent to the LLM (aggregated), and admin oversight.
- Account deletion removes PII; anonymized aggregate event stats may remain.
- Data export on request (phase 1 or manual operator process).
- Privacy policy and terms required before pilot.

### 6.3 Minors

- 18+ account holders only.
- Kids are represented only as age bands in a household; no child accounts or names.
- Family events require a guardian present; no unsupervised minor-adult mixing.
- No photos of minors; no photo sharing in MVP.
- Legal review for COPPA/state laws is pending; launch family events with guardian rules enabled.

### 6.4 Fair housing, accessibility, and content

- Do not use protected characteristics (race, religion, sex, disability, familial status, national origin, etc.) to include or exclude residents.
- Interest-based events are open to all eligible residents; age policy applies only where legally appropriate.
- No identity-based affinity events in MVP without legal review.
- No political/religious campaigning, solicitation, or commercial promotion.
- Venues must be accessible when accommodation needs are known; include accessibility notes.
- Content moderation for harassment, hate, sexual content, violence, and spam.
- Report/block/suspend process for unsafe behavior; no background checks, and the UI must set expectations.

### 6.5 LLM and third parties

- Use OpenRouter with providers that offer no-training-on-data and a DPA; configure zero data retention if available.
- Send only aggregated, de-identified context; no PII, no raw feedback, no emails or names.
- Send only curated amenity records; never raw POPS or Parks Properties attributes.
- Redact prompts and tool logs; restrict access to traces.
- Budget caps and per-run token limits; alert on anomalies.
- NYC Open Data, ArcGIS, NWS, Google Places, and Open-Meteo: comply with terms, attribution, and caching limits; keys stay server-side.

### 6.6 Application security

- TLS everywhere; encryption at rest via managed Postgres.
- Secrets in a secret manager or env; never in the repo; rotate on incident.
- Auth: OTP rate limits, session expiry/rotation, secure token storage on device.
- API: Zod validation, rate limits, idempotency, no mass assignment, no PII in URLs.
- RLS, scoped DB roles, and authz tests for every endpoint.
- Dependency and secret scanning in CI.
- Incident response: kill switch, revoke keys, notify affected users, postmortem.

### 6.7 Legal review checklist

- Fair housing/ADA (US) or local equivalent.
- Event liability, insurance, waivers, and property manager agreements.
- Minors, COPPA, and state privacy laws.
- Privacy policy, terms, consent, data deletion, and export.
- LLM and places vendor DPAs and data residency.
- NYC Open Data and ArcGIS license review, including POPS/Parks Properties third-party disclosure restrictions.
- NWS and Open-Meteo terms and attribution.
- Alcohol and age-restricted event policy.

## 7. Engineering conventions

- TypeScript strict; no `any` without a comment and justification.
- Zod schemas at every boundary (API, agent tools, env, forms); infer types from schemas.
- Shared contracts live in `packages/shared`; mobile and API import the same schemas.
- Dates: ISO 8601 UTC in DB/API; convert with building timezone at edges (`date-fns-tz`). Never use device timezone for event scheduling.
- IDs: UUIDv7; expose opaque IDs only.
- DB: forward-only migrations; review generated SQL; never edit applied migrations; RLS changes require authz tests.
- Errors: typed codes; user-safe messages; no PII or secrets in errors or logs.
- Logging: structured; request_id and building_id; hash user IDs; no PII.
- Tests: unit and integration for API/agent/db; component tests for mobile; authz matrix and RLS tests; agent eval for prompt/tool changes.
- Prompts: versioned in `packages/agent/prompts`; record `prompt_version` in `agent_runs`; changes require eval results.
- Agent tools: Zod input/output, building scope injected, least privilege, audit every call.
- Policy engine: pure functions, unit-tested, no LLM calls, cannot be bypassed by prompts.
- Amenities: store source, license notes, verification status, and attribution; only verified records are agent-visible.
- Never send raw NYC dataset payloads to the LLM; curated records only.
- Feature flags for risky behavior; default off.
- Git: Conventional Commits; small PRs; PR description includes risk, privacy, agent impact, and test plan.
- Definition of done:
  - Acceptance criteria met; tests added or updated.
  - `pnpm lint`, `pnpm typecheck`, and `pnpm test` pass.
  - Migration and RLS tests if schema changed.
  - Agent eval if prompt/tool/policy changed.
  - Privacy/security review if data collection or access changed.
  - Docs and AGENTS.md updated for architectural changes.
  - No secrets or PII in code, logs, fixtures, or screenshots.

## 8. Commands (planned; create during scaffolding)

```bash
pnpm install
pnpm dev                     # turbo: api + worker + mobile
pnpm lint
pnpm typecheck
pnpm test
pnpm db:generate             # drizzle migration from schema
pnpm db:migrate
pnpm db:seed                 # demo building/residents/amenities
pnpm data:refresh-amenities      # pull NYC amenity candidates as unverified
pnpm data:refresh-local-events   # pull NYC Parks events next 14 days
pnpm --filter @boroughbuddy/mobile start
pnpm --filter @boroughbuddy/agent eval
```

These commands do not exist yet. The first scaffolding PR should add them and update this section.

## 9. Roadmap

- Phase 0 — Foundation: monorepo, CI, env validation, auth, DB schema/RLS, East Village NTA seed, amenity ingestion/curation, API skeleton, mobile shell.
- Phase 1 — MVP: onboarding, event feed/detail/RSVP/waitlist, optional approval + auto-publish, weekly agent v0, notifications, feedback, audit, pilot metrics.
- Phase 2 — Pilot hardening: waitlist polish, weather, recurring series, web admin, analytics, amenity curation, prompt tuning, trust and safety tooling, library source if available.
- Phase 3 — Scale: self-serve building onboarding, resident-proposed events, moderated chat, calendar sync, localization, PMS integrations, auto-publish experiment.

## 10. Glossary

- **Building**: apartment community tenant.
- **Facility**: building-owned space (roof, lounge, gym, courtyard).
- **Amenity**: curated nearby public place (park, plaza, POPS, garden, cafe, community space); libraries are out of MVP.
- **Signal**: aggregated resident preference or availability data used by the agent.
- **Proposal**: agent-created event; pending admin approval only in approval mode.
- **Policy engine**: deterministic code that validates events; not the LLM.
- **Run**: one agent planning execution for one building.
- **Opt-in**: resident consent to include their signals in planning.

## 11. Decisions to confirm before scaffolding

1. Stack: TypeScript monorepo, Expo, Fastify, Postgres, Drizzle, pg-boss, TypeScript DeepAgents SDK, OpenRouter.
2. Agent autonomy: auto-publish after policy; optional per-building approval default off; admin pause/cancel/audit.
3. Business model: free pilot; monetization deferred.
4. Launch jurisdiction: NYC East Village NTA `MN0303`; minors, alcohol, and event liability pending legal review.
5. Amenity sources: NYC Open Data + ArcGIS + manual curation; Google Places for hours/place IDs; libraries out.
6. Weather: NWS primary; Open-Meteo fallback.
7. Hosting: Render + managed Postgres; EAS.
