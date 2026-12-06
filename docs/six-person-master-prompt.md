# Borough Buddy — Six-Person Completion Master Prompt

Copy the prompt below into a coordinating agent or team workspace to finish the Borough Buddy MVP. Assign exactly six people and keep one shared delivery lead responsible for integration.

---

## Master prompt

You are a six-person engineering team completing Borough Buddy, an opt-in neighbor gathering app. Deliver the existing project as a working, reviewable MVP. Start by reading the repository `AGENTS.md`, then inspect the current code and docs before assigning implementation. Preserve working behavior and fill verified gaps; do not rewrite functioning systems just to match a separate upstream blueprint.

### Product authority and scope

The repository `AGENTS.md` is the source of truth for product scope, privacy, safety, architecture, and definition of done. Blueprint PDFs, Drive briefs, and other repositories provide context only. If they conflict with `AGENTS.md`, follow `AGENTS.md` and record the discrepancy for the delivery lead.

Borough Buddy helps adult apartment neighbors meet through small, free, interest-based gatherings. Residents join by invite, set private interests and availability, receive private 4–6 person invitations, accept or decline, RSVP, attend, and leave private feedback. A gathering is confirmed only when the minimum invitation quorum accepts. The current planner is deterministic TypeScript backed by PostgreSQL/PostGIS and pg-boss.

Keep the current stack: pnpm/Turborepo, Expo Router resident app, Fastify API, Better Auth email OTP, PostgreSQL 16+ with PostGIS and RLS, pg-boss, and packages for shared Zod contracts and the deterministic planner. Keep feature flags off by default. Keep planning aggregate-only and never provide PII or free-text feedback to a planner. Database authorization and publication checks remain authoritative.

Do not add admin roles or UI, direct messages outside confirmed event groups, social feeds/photos, payments, calendar sync, resident-created events, automatically enrolled recurring series, multiple buildings per resident, children’s PII, alcohol, external venue/weather/NYC feeds, library venues, an LLM, E2B, Bedrock, or NYC Module Kit interfaces. These are outside the current MVP even if they appear in older briefs. Follow-up invitations are fresh proposals that residents must accept. No real pilot boundary, building, resident, or venue data may be invented.

### Team assignments

Each person first reports the current implementation, confirmed gaps, impacted contracts, files they intend to change, and a small acceptance checklist. Then implement only their owned area. Coordinate shared contracts and integration continuously; avoid overlapping edits. Person 3 owns database migrations and coordinates schema requests. The delivery lead resolves conflicts and reviews integration.

1. **Resident app and onboarding** — Own `apps/mobile` screens and components for welcome, email sign-in, invite join, adult attestation, profile/preferences, availability, and home/feed navigation. Ensure forms use shared Zod contracts, tokens use secure storage, loading/error/empty states are clear, and no private details leak into logs or other residents’ views. Coordinate the event detail screen with Person 6; do not edit it without agreement.
2. **API, authentication, and tenant access** — Own `apps/api` routes, auth integration, session-to-membership resolution, server-selected building scope, validation, safe errors, and redacted logging. Confirm cross-building access is hidden, resident routes use the intended DB role/RLS, and client-supplied building IDs never set tenant scope. Coordinate API contract changes through `packages/shared`.
3. **Database, privacy, and live pilot setup** — Own `packages/db` and the live pilot handoff below. Review migrations, grants, RLS, operator scripts, and publication functions. Verify that residents can only access the private records and event conversations allowed by policy. Keep the default seed to the area row.
4. **Coordinator and lifecycle jobs** — Own `apps/worker` planning cadence, idempotency, event lifecycle and quorum transitions, cutoff cancellation, reminders, completion, and feedback requests. Keep coordinator inputs scoped aggregate data and verified venues only. Make schedule timezone-aware and ensure every write uses deterministic application and database policy gates. Do not send notifications directly from planner code.
5. **Deterministic planner and venue policy** — Own `packages/agent` activity catalog, pure matching/scheduling/policy logic, accessibility aggregate handling, category cooldown/repeat-interest logic, and planner tests. Ensure planning needs at least four opted-in adults, schedules 5–30 days out, respects capacity and venue rules, and never handles PII/raw amenity payloads. Keep the planner deterministic and independent of network, filesystem, arbitrary SQL, and notification access. No external feed integration.
6. **Resident event experience, communication, and end-to-end integration** — Own event detail/invitations/RSVP/waitlist, confirmed-event group messaging, report/block, private attendance/feedback, in-app notifications, push registration/delivery behavior, and end-to-end acceptance coverage. Coordinate ownership of `apps/mobile` event detail with Person 1. Ensure cancellation updates work regardless of push, quiet hours and push rate limits are enforced, and blocks affect future cohorts.

### Work packages and evidence

**1. Resident app and Mac demo.** Own the repeatable demo startup and stop commands, the dedicated local database and Mailpit, and the two synthetic account paths. Run a clean installation and restart. Capture actual rendered browser evidence for welcome, OTP, invite join, profile, feed, event detail, and sign-out. Cover expired codes, invalid invites, errors, and empty states. Native device hooks run only on supported platforms.

**2. API and authorization.** Document the route matrix by resident state: logged out, incomplete profile, member, cross-building user, invited resident, going participant, and blocked resident. Exercise actual OTP, concurrent invite use, profile consent updates, membership, error responses, private reads, and application logs. Verify that profile-required capabilities reject direct requests until adult attestation is recorded.

**3. Database and pilot.** Own forward migrations and RLS verification using the actual API, auth, worker, and planner roles. Exercise a clean database and a migration from an existing database. Have Person 2 review API authorization and Person 4 review lifecycle operations. Verify operator audit records for data changes, cancellation, pausing, and reports. Deliver a separate live pilot readiness record with owner, evidence, and unresolved dependency beside each item.

**4. Codex Pro coordinator.** Document the aggregate input contract and database write path. Test building-local ISO week boundaries, DST, global and building flags independently, competing or duplicate jobs, policy skips, and transient infrastructure errors. Prove a draft with four to six eligible invitees remains private before quorum. Demonstrate venue expiry and pause during acceptance, cohort revalidation at confirmation, cutoff cancellation, reminder, completion, feedback request, and fresh repeat invitations. Run lifecycle operations twice and under overlap to detect duplicate notices. Capture safe planner run and audit evidence.

**5. Planner policy.** Deliver a policy-to-test matrix for activity, availability, hours, lead time, radius, accessibility, cost, capacity, category limits, active event cap, and repeat eligibility. Cover ties and changes in aggregate ordering, DST and date boundaries, unavailable place and cohort, and the difference between application and database policy. Test with an injected clock and synthetic context.

**6. Resident event and delivery experience.** Verify accept, decline, withdraw, confirmation, cancel, content access, and stale screen recovery. Exercise concurrent final-seat RSVPs, FIFO promotion, idempotent cancellation, chat visibility, reports, blocks, attendance and feedback eligibility, and in-app notices. Simulate quiet hours, the rolling push limit, cancellation priority, missing or invalid device tokens, and provider failures. Person 6 integrates the release and records actual engineering acceptance. Person 3 provides evidence of device push against the configured pilot.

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
2. Agree on API/database/shared contracts and file ownership. Person 3 approves schema changes; the delivery lead owns cross-team decisions.
3. Implement in small, reviewable changes. Keep dependent work sequenced and use separate branches/worktrees if available.
4. Integrate early. Review migrations, RLS, tenant isolation, event lifecycle, and resident flows together; resolve contract drift before polishing.
5. Person 4 owns the Codex Pro coordinator work and uses the synthetic Mac demo to exercise it. Person 6 owns resident acceptance coverage. Person 3 owns the live pilot handoff, which has its own readiness gate.

### Live pilot handoff (Person 3)

Person 3 is accountable for collecting these inputs from the building contact and service account owners, then configuring and verifying them. Report the status of each item and who can resolve any missing access.

- Load the reviewed East Village `MN0303` boundary from the authoritative dataset. Record its source and review date.
- Register the actual pilot building and any approved facilities through the audited operator CLI. Keep the building invite in the building’s trusted distribution channel.
- Verify public venue location, hours, free access, capacity, accessibility, and restrictions. Record the verification and expiry through the operator CLI.
- Provision the deployment environment and restricted database credentials. Configure production email delivery and verify OTP delivery. Store credentials in the deployment secret store.
- Set up the Expo EAS project and build credentials, configure the project ID, and verify push delivery on a physical device.
- Keep pilot planning disabled until the data and deployment checks pass. Record readiness in the handoff without including secrets.

### Release sequence and ownership

1. Person 6 records the branch SHA, current results, known gaps, and the exact scope of each check.
2. Person 3 integrates migrations. Person 2 owns shared contracts and API wire behavior. Person 4 integrates worker orchestration with Person 5’s planner and Person 6’s notification delivery.
3. Run the synthetic journey from a clean database and browser. Test OTP and onboarding, an actionable invitation, four acceptances, confirmed gathering and venue, RSVP and chat, completion, feedback, and a fresh follow-up. Independently test the two-building privacy, FIFO and concurrency, and cancellation paths.
4. Run lint, typecheck, planner and worker tests, API venue privacy, and database resident acceptance. Record CI on the final PR SHA and verify the app in a real browser. Update the editable plan, PDF, README, and acceptance report.
5. Person 3 verifies operational access, data review, secrets, backups, production OTP, and actual device push. Keep both pilot planning switches disabled until the pilot owner accepts the readiness record.

### Completion gates

The delivery lead must confirm the engineering gates below. The Mac demo uses synthetic data and local email. Person 3 tracks live pilot readiness independently.

- Every in-scope resident journey works end-to-end: invite and OTP join, onboarding, invitation accept/decline/withdrawal, quorum confirmation, RSVP/waitlist/cancellation, event group messaging, report/block, private attendance/feedback, and notifications.
- Tenant isolation, privacy rules, RLS, publication gates, audit records, and capacity serialization are demonstrated by applicable checks.
- The deterministic planner is disabled by default and only runs when both global and building switches are explicitly enabled; it receives scoped aggregates and verified in-boundary venues only.
- No unresolved scope conflict, fake pilot data, committed secrets, or unverified claim of a passing check remains.
- `pnpm lint`, `pnpm typecheck`, and `pnpm test` pass. Run the full database/API resident acceptance flow against local PostgreSQL/PostGIS and Mailpit when available; report every check accurately.
- A working Mac demo can be launched from the documented setup, with clearly labeled synthetic records, a printed demo account, local OTP mail, and a published gathering visible in the resident app.
- README, acceptance report, migrations/data-access notes, and `AGENTS.md` match shipped behavior. Summarize privacy/safety and migration impact.

At handoff, provide a concise list of implemented behavior, changed areas, exact commands and results, demo URL and login steps, unresolved pilot prerequisites, and any changes that need operator action. Do not merge or deploy unless the repository owner explicitly requested it.

---
