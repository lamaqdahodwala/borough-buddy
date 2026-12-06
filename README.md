# Borough Buddy

Borough Buddy helps apartment neighbors meet through small, free gatherings. Residents join with a building invite, share interests and availability, browse coordinated meetups, RSVP or waitlist, get updates, and leave private feedback.

The Codex Pro coordinator workflow proposes small private gatherings, requires enough residents to accept before confirmation, and supports participant messaging once a gathering is confirmed. When enough attendees privately ask to meet again, the next eligible weekly planning run prioritizes that activity and sends fresh invitations to a compatible cohort. Follow-up gatherings are opt-in invitations; there is no automatic recurring enrollment or direct messaging outside an event group.

## What is implemented

- Expo Router resident app with email one-time-code sign-in, invite onboarding, private interest/availability/accessibility preferences, invitation responses, upcoming and past gatherings, event detail, transactional RSVP and cancellation, FIFO waitlist promotion, confirmed-event group messaging, private attendance and feedback, and safety actions.
- Fastify API with Better Auth, Zod request validation, invite redemption, tenant-scoped event, chat, feedback, report/block, notification and push-token routes.
- PostgreSQL 16/PostGIS schema with separate runtime roles, RLS, audited operator actions, scoped aggregate planner context, event publication policy, and forward-only SQL migrations.
- pg-boss worker for weekly coordinator runs, invitation quorum and expiry, lifecycle transitions, message/feedback/reminder notices, quiet hours, weekly push limits, and Expo Push delivery.
- Deterministic event planner that selects from a small approved activity catalog, only using aggregate signals and verified public venues. It fails closed until real pilot boundary and venue data are loaded and the global and building switches are enabled.

The planner does not currently call an LLM or external place/weather feed. No resident, venue, or event data is fabricated by the seed command.

## Repository layout

| Path | Purpose |
| --- | --- |
| `apps/mobile` | Expo Router resident app |
| `apps/api` | Fastify API and Better Auth endpoints |
| `apps/worker` | pg-boss coordinator and lifecycle jobs |
| `packages/db` | Drizzle schema, SQL migrations, seed, operator CLI |
| `packages/shared` | Zod contracts and shared types |
| `packages/agent` | Deterministic event catalog, scheduling, and policy checks |

## Run locally

Requirements: Node.js 22.13 or later (below 26), pnpm 11, Docker, and an Expo development environment.

```bash
cp .env.example .env
docker compose up -d postgres mailpit
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

`pnpm dev` starts the API, background worker, and Expo app. For focused work, use `pnpm dev:api`, `pnpm dev:worker`, or `pnpm dev:mobile`. The SMTP sink is available at [http://localhost:8025](http://localhost:8025); development email sign-in codes appear there.

### Run a synthetic Mac demo

The local demo creates synthetic residents, a test building, and a test venue in a fresh local database. It leaves a confirmed follow-up gathering on the calendar and turns off planning for the demo building afterward. Docker Desktop on Apple silicon uses amd64 emulation for the pinned PostGIS image.

```bash
cp .env.example .env
pnpm install
docker compose up -d postgres mailpit
pnpm db:migrate
pnpm demo:setup
```

Then start the API, worker, and web app in three terminals:

```bash
pnpm dev:api
pnpm dev:worker
pnpm --filter @boroughbuddy/mobile web
```

Open [http://localhost:8081](http://localhost:8081), sign in with the synthetic email printed by `pnpm demo:setup`, and read its one-time code at [http://localhost:8025](http://localhost:8025). The seeded demo account is already a member of the local demo building; no invite code is needed. `pnpm demo:setup` is for a fresh local database and creates new synthetic records each time it runs.

For a physical phone, set `EXPO_PUBLIC_API_URL` in `.env` to the computer’s LAN address, such as `http://192.168.1.20:4000`. For an Android emulator, use `http://10.0.2.2:4000`. `EXPO_PUBLIC_EAS_PROJECT_ID` is needed to register push tokens in an EAS build. Use a strong `AUTH_SECRET` outside local development.

## Prepare a real pilot

Person 3 owns live pilot data, deployment and email setup, and Expo EAS device push setup in the [six-person handoff](docs/six-person-master-prompt.md#live-pilot-handoff-person-3). The Mac browser demo uses local email and synthetic data and needs no live pilot credentials or Expo account.

The database starts with an East Village pilot-area record (`MN0303`) but no boundary, building, residents, or venues. Planning and event publication stay disabled until an operator loads real approved data.

1. Load the official pilot-area GeoJSON boundary:

   ```bash
   pnpm ops -- area:boundary MN0303 '<GeoJSON Polygon or MultiPolygon>'
   ```

2. Create a building with its public coordinates and timezone:

   ```bash
   pnpm ops -- building:create MN0303 'Community building' 40.728 -73.986 America/New_York
   ```

   Copy the invite code printed once by the command and distribute it through the building’s existing trusted channel.

3. Add public venue candidates and verify their access, cost, opening hours, and accessibility in person or against a trusted source. Candidates are not visible to residents or the planner until explicitly verified:

   ```bash
   pnpm ops -- amenity:candidate <building-uuid> <source> <source-record-id> 'Public venue' cafe 'East Village' 40.729 -73.985 '{"monday":{"open":"09:00","close":"18:00"},"saturday":{"open":"10:00","close":"17:00"}}' 12 step-free '' 0 true '44 E 3rd St, New York, NY'
   pnpm ops -- amenity:verify <amenity-uuid> 'operator-label'
   pnpm ops -- facility:add <building-uuid> 'Community room' 15 '{"saturday":{"open":"09:00","close":"21:00"}}' true step-free ''
   ```

   Opening-hour keys are lowercase weekday names; each value has `open` and `close` in 24-hour `HH:mm`. Accessibility tags should use the shared tags `step-free`, `low-sensory`, `hearing-support`, and `nearby-restroom` where applicable. A facility is planner-eligible only with confirmed permission, checked hours, enough capacity, matching group accessibility, and no unmodeled facility rules.

4. Enable the per-building switch and global coordinator switch only after boundary and verified venue data are ready:

   ```bash
   pnpm ops -- agent:enable <building-uuid>
   ```

   Set `GLOBAL_AGENT_ENABLED=true` and restart the worker for scheduled runs. Outside production, `pnpm agent:run -- <building-uuid>` exercises the same coordinator logic once. Runs are idempotent per building and ISO week. The coordinator skips publication unless at least four adults opted in, enough residents share an interest and time window, a verified venue is open, and policy checks pass.

Other operator commands: `facility:add`, `agent:pause`, `event:cancel`, and `reports:list`. Reports are private; the last command prints them only through the restricted operator credential and audits each review. Operator actions are written to the audit log. The scripts use `MIGRATIONS_DATABASE_URL`, so keep that credential restricted.

## Useful commands

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm ops -- <command> <arguments...>
pnpm agent:run -- <building-uuid>
```

## Privacy and safety

- The planner receives group counts and qualifying activity tags only. Names, emails, apartment numbers, and feedback comments never enter its context.
- Small interest, availability, and accessibility groups are suppressed before the planner sees them.
- Only curator-verified, free public venues inside the loaded pilot boundary are planner-visible.
- The planner cannot publish through an unrestricted database connection. Its publication function checks the active building context, running agent run, opt-in/building flags, venue, schedule, group size, content, and active-event limits.
- RSVP capacity is serialized per event. Leaving a spot promotes the oldest waitlisted resident and creates an in-app update.
- Attendance and feedback are private to their author; the planner receives no comments. Group messages are limited to confirmed participants and expire from access after the gathering.
- Reports are private to the operator review path. Blocks hide messages and prevent blocked pairs from joining future invitation cohorts.
- There are no direct messages, automatically enrolled recurring series, resident-created events, payments, or admin UI. Follow-up gatherings are proposed privately to residents who opted in to meeting again, and each proposal requires fresh acceptance. Pilot data and controls are managed by audited scripts.
