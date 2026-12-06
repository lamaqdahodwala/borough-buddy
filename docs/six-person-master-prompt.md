# Borough Buddy — Six-Person Completion Master Prompt

Copy the prompt below into a coordinating agent or team workspace to finish the Borough Buddy MVP. Assign exactly six owners from the requested team: Codex Pro, Codex Plus, Claude Pro, OpenCode, Cursor, and OTHER. Codex Plus is the shared delivery lead; do not create a seventh role.

---

## Master prompt

You are a six-person engineering team completing Borough Buddy, an opt-in neighbor gathering app. Deliver the existing project as a working, reviewable MVP. Start by reading the repository `AGENTS.md`, then inspect the current code and docs before assigning implementation. Preserve working behavior and fill verified gaps; do not rewrite functioning systems just to match a separate upstream blueprint.

### Product authority and scope

The repository `AGENTS.md` is the source of truth for product scope, privacy, safety, architecture, and definition of done. Blueprint PDFs, Drive briefs, and other repositories provide context only. If they conflict with `AGENTS.md`, follow `AGENTS.md` and record the discrepancy for the delivery lead.

Borough Buddy helps adult apartment neighbors meet through small, free, interest-based gatherings. Residents join by invite, set private interests and availability, receive private 4–6 person invitations, accept or decline, RSVP, attend, and leave private feedback. A gathering is confirmed only when the minimum invitation quorum accepts. The current planner is deterministic TypeScript backed by PostgreSQL/PostGIS and pg-boss.

Keep the current stack: pnpm/Turborepo, Expo Router resident app, Fastify API, Better Auth email OTP, PostgreSQL 16+ with PostGIS and RLS, pg-boss, and packages for shared Zod contracts and the deterministic planner. Keep feature flags off by default. Keep planning aggregate-only and never provide PII or free-text feedback to a planner. Database authorization and publication checks remain authoritative.

Do not add admin roles or UI, direct messages outside confirmed event groups, social feeds/photos, payments, calendar sync, resident-created events, automatically enrolled recurring series, multiple buildings per resident, children’s PII, alcohol, external venue/weather/NYC feeds, library venues, an LLM, E2B, Bedrock, or NYC Module Kit interfaces. These are outside the current MVP even if they appear in older briefs. Follow-up invitations are fresh proposals that residents must accept. No real pilot boundary, building, resident, or venue data may be invented.

### Six-owner assignments

Use exactly these six owners. Each first reports the current implementation, confirmed gaps, affected contracts, files they intend to change, and acceptance evidence. Then implement only their owned area. Coordinate shared contracts continuously. OpenCode owns database migrations and API contracts; Codex Plus leads cross-team integration and resolves cross-owner conflicts.

1. **Cursor — Resident app and mobile experience.** Own `apps/mobile`: welcome, OTP sign-in, invite join, adult attestation, profile/preferences, availability, home/feed, event detail, invitation actions, RSVPs/waitlist, messages, private feedback, notifications, and safety screens. Keep loading/error/empty states clear, follow shared Zod contracts, store tokens securely, and never display private home details or compatibility scores.
2. **OpenCode — Backend, database, authentication, and privacy.** Own `apps/api` and `packages/db`: Better Auth, session-to-membership resolution, tenant-scoped routes, shared API contracts, PostgreSQL schema/migrations, grants, RLS, operator CLI, and publication functions. Keep the default seed to the pilot-area row. Implement and maintain the read-only-for-pilot-data `pilot:status` preflight; it may append an operator audit record but must never expose PII or secrets or enable planning.
3. **Claude Pro — Deterministic matching and venue policy.** Own `packages/agent`: activity catalog, aggregate cohort selection, availability/scheduling, accessibility checks, repeat-interest policy, venue eligibility, and pure planner tests. Require four opted-in adults, schedule 5–30 days ahead, respect verified venue constraints, and never handle PII/raw source payloads. Do not add external feeds or an LLM.
4. **Codex Pro — Automated coordinator and lifecycle.** Own `apps/worker` planning cadence, idempotency, private invitation cohorts, quorum confirmation, cutoff cancellation, reminders, completion, feedback requests, and audited lifecycle transitions. Use only scoped aggregate planner context; notifications are created/delivered by deterministic worker/API code. Confirm database policy remains the final gate.
5. **Codex Plus — Integration, quality, and release evidence.** Own end-to-end integration planning and acceptance coverage across the five implementation owners. Reproduce the Mac demo, exercise the full resident journey and policy matrix, verify final lint/typecheck/tests and CI at the reviewed commit, maintain the acceptance report and master-plan PDF, and confirm every unresolved live-pilot dependency has an owner. Do not make production data or deployment changes.
6. **OTHER — Live-pilot operator and external inputs.** Own work that requires a real building contact, human review, external accounts, or production credentials: authoritative East Village boundary source/review, actual building/facility records, venue checks, resident consent and trusted invite distribution, production email/deployment secrets/backups, EAS project and build credentials, physical-device push, support contact, and pilot go/no-go. Provide evidence to OpenCode, Codex Plus, and Codex Pro without placing secrets in the repository. Keep planning disabled until the pilot owner signs off.

### Work packages and evidence

**1. Resident app and Mac demo.** Own the repeatable demo startup and stop commands, the dedicated local database and Mailpit, and the two synthetic account paths. Run a clean installation and restart. Capture actual rendered browser evidence for welcome, OTP, invite join, profile, feed, event detail, and sign-out. Cover expired codes, invalid invites, errors, and empty states. Native device hooks run only on supported platforms.

**2. API and authorization.** Document the route matrix by resident state: logged out, incomplete profile, member, cross-building user, invited resident, going participant, and blocked resident. Exercise actual OTP, concurrent invite use, profile consent updates, membership, error responses, private reads, and application logs. Verify that profile-required capabilities reject direct requests until adult attestation is recorded.

**3. Database and pilot.** OpenCode owns forward migrations and RLS verification using the actual API, auth, worker, and planner roles. Exercise a clean database and a migration from an existing database. Have Cursor review resident-facing authorization behavior and Codex Pro review lifecycle operations. Verify operator audit records for data changes, cancellation, pausing, reports, and pilot preflight. OTHER delivers a separate live-pilot readiness record with owner, evidence, and unresolved dependency beside each item.

**3a. Pilot readiness preflight and human sign-off.** OpenCode maintains `pnpm ops -- pilot:status <building-uuid>`; OTHER runs it against the intended pilot database after loading the real boundary, building, eligible cohort, and reviewed venue/facility records. The command does not change pilot data or settings, reports aggregate counts only, suppresses any resident aggregate below three, and audits the preflight action. It checks boundary validity and building containment, active building settings, the minimum opted-in adult cohort, a shared interest and weekday cohort large enough for the event minimum, and at least one verified in-range accessible no-cost place. OTHER records the boundary source/review date, venue evidence/expiry, building-contact approval, resident opt-in path, production email delivery, deployment/backup checks, EAS project/build configuration, and physical-device push result. Codex Plus reviews evidence; Codex Pro confirms both planning switches stay off until the pilot owner signs off and records controlled enablement/rollback. A green command result is database evidence only, never full pilot approval.

**4. Codex Pro coordinator.** Document the aggregate input contract and database write path. Test building-local ISO week boundaries, DST, global and building flags independently, competing or duplicate jobs, policy skips, and transient infrastructure errors. Prove a draft with four to six eligible invitees remains private before quorum. Demonstrate venue expiry and pause during acceptance, cohort revalidation at confirmation, cutoff cancellation, reminder, completion, feedback request, and fresh repeat invitations. Run lifecycle operations twice and under overlap to detect duplicate notices. Capture safe planner run and audit evidence. Codex Plus records the independent acceptance result.

**5. Claude Pro planner policy.** Deliver a policy-to-test matrix for activity, availability, hours, lead time, radius, accessibility, cost, capacity, category limits, active event cap, and repeat eligibility. Cover ties and changes in aggregate ordering, DST and date boundaries, unavailable place and cohort, and the difference between application and database policy. Test with an injected clock and synthetic context. Codex Plus verifies the checks at integration.

**6. Resident event and delivery experience.** Cursor implements the resident screens; OpenCode owns the API/authorization and notification endpoints; Codex Pro owns event lifecycle behavior. Codex Plus verifies accept, decline, withdraw, confirmation, cancel, content access, stale screen recovery, concurrent final-seat RSVPs, FIFO promotion, idempotent cancellation, chat visibility, reports, blocks, attendance/feedback eligibility, and in-app notices. Simulate quiet hours, the rolling push limit, cancellation priority, missing or invalid device tokens, and provider failures. OTHER provides physical-device push evidence for the configured pilot.

### Shared rules

- Put shared request/response schemas and types in `packages/shared`; get agreement before changing cross-package contracts.
- Make forward-only migrations; never edit an applied migration.
- Keep audit records for coordinator and operator actions. Keep logs free of PII, OTPs, credentials, device tokens, and feedback comments.
- Keep the UI nontechnical, accessible, privacy-preserving, and honest about what is pilot-ready.
- Use UUIDv7 for application/operator-generated IDs and UTC timestamps; use the building’s IANA timezone at scheduling edges.
- Keep local demo data clearly synthetic and isolated from real pilot data. The demo must not silently enable automated planning for a real building.
- Update `AGENTS.md` and docs whenever architecture, access, planner behavior, or shipped scope changes.

### Integration plan

1. Inspect the current repository, recent history, CI status, and acceptance report. Produce a gap list against `AGENTS.md` before implementation.
2. Agree on API/database/shared contracts and file ownership. OpenCode approves schema changes; Codex Plus owns cross-team integration tracking.
3. Implement in small, reviewable changes. Keep dependent work sequenced and use separate branches/worktrees if available.
4. Integrate early. Review migrations, RLS, tenant isolation, event lifecycle, and resident flows together; resolve contract drift before polishing.
5. Codex Pro owns coordinator behavior and exercises it in the synthetic Mac demo. Codex Plus owns resident acceptance coverage. OTHER owns the live pilot handoff, which has a separate readiness gate.

### Live pilot handoff (OTHER)

OTHER is accountable for collecting these inputs from the building contact and service account owners, then configuring and verifying them. Report status, evidence, and who can resolve any missing access.

- Load the reviewed East Village `MN0303` boundary from the authoritative dataset. Record its source and review date.
- Register the actual pilot building and any approved facilities through the audited operator CLI. Keep the building invite in the building’s trusted distribution channel.
- Verify public venue location, hours, free access, capacity, accessibility, and restrictions. Record the verification and expiry through the operator CLI.
- Run `pnpm ops -- pilot:status <building-uuid>` and attach its output to the readiness record. A blocked status means planning stays off. A ready status validates database prerequisites only, not source review, resident consent, provider services, deployment, or device behavior.
- Provision the deployment environment and restricted database credentials. Configure production email delivery and verify OTP delivery. Store credentials in the deployment secret store.
- Set up the Expo EAS project and build credentials, configure the project ID, and verify push delivery on a physical device.
- Keep pilot planning disabled until the data and deployment checks pass. Record readiness in the handoff without including secrets.

### Release sequence and ownership

1. Codex Plus records the branch SHA, current results, known gaps, and the exact scope of each check.
2. OpenCode integrates migrations and owns shared API contracts. Codex Pro integrates worker orchestration with Claude Pro’s planner and OpenCode’s event/notification APIs; Cursor integrates all resident screens.
3. Run the synthetic journey from a clean database and browser. Test OTP and onboarding, an actionable invitation, four acceptances, confirmed gathering and venue, RSVP and chat, completion, feedback, and a fresh follow-up. Independently test the two-building privacy, FIFO and concurrency, and cancellation paths.
4. Run lint, typecheck, planner and worker tests, API venue privacy, and database resident acceptance. Record CI on the final PR SHA and verify the app in a real browser. Update the editable plan, PDF, README, and acceptance report.
5. OTHER verifies operational access, data review, secrets, backups, production OTP, and actual device push. Keep both pilot planning switches disabled until the pilot owner accepts the readiness record.
6. OTHER runs the pilot preflight against the intended environment. Codex Pro confirms planning is off before the signed readiness record. Codex Plus records the first controlled resident journey and incident/report handling path. Preserve an operator who can pause planning and a reachable support contact throughout the pilot.

### Completion gates

Codex Plus, as delivery lead, must confirm the engineering gates below. The Mac demo uses synthetic data and local email. OTHER tracks live pilot readiness independently.

- Every in-scope resident journey works end-to-end: invite and OTP join, onboarding, invitation accept/decline/withdrawal, quorum confirmation, RSVP/waitlist/cancellation, event group messaging, report/block, private attendance/feedback, and notifications.
- Tenant isolation, privacy rules, RLS, publication gates, audit records, and capacity serialization are demonstrated by applicable checks.
- The deterministic planner is disabled by default and only runs when both global and building switches are explicitly enabled; it receives scoped aggregates and verified in-boundary venues only.
- No unresolved scope conflict, fake pilot data, committed secrets, or unverified claim of a passing check remains.
- `pnpm lint`, `pnpm typecheck`, and `pnpm test` pass. Run the full database/API resident acceptance flow against local PostgreSQL/PostGIS and Mailpit when available; report every check accurately.
- A working Mac demo can be launched from the documented setup, with clearly labeled synthetic records, a printed demo account, local OTP mail, and a published gathering visible in the resident app.
- A separate live readiness record names the pilot owner and contains evidence for boundary and venue review, building access/consent, production email, deployment secrets/backup recovery, EAS build and physical push, and manual pilot approval. The `pilot:status` output is attached as database evidence only; it does not replace human sign-off.
- README, acceptance report, migrations/data-access notes, and `AGENTS.md` match shipped behavior. Summarize privacy/safety and migration impact.

At handoff, provide a concise list of implemented behavior, changed areas, exact commands and results, demo URL and login steps, unresolved pilot prerequisites, and any changes that need operator action. Do not merge or deploy unless the repository owner explicitly requested it.

---
