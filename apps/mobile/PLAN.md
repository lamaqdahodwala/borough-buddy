# Borough Buddy — Member 1 Mobile Implementation Plan

## Current Repository State

- Active branch: `feature/mobile-app` (clean working tree, synced with `origin/feature/mobile-app`).
- Existing files: only `README.md` and `AGENTS.md`.
- Missing: `apps/mobile/`, `packages/contracts/`, `docs/api-contracts.md`, and root workspace config.
- Local toolchain ready: Node `v22.20.0`, pnpm `12.26.0`.

## Conflict Resolution Log

Precedence applied: **Spec + User Adjustments** (product & scope) > **Member 1 Assignment** (screen details) > **`AGENTS.md`** (engineering conventions only).

- **Product model (`AGENTS.md` vs Spec):** `AGENTS.md` describes a single-building, invite-code event app with no chat and no libraries. **Resolution:** Follow the Spec — East Village neighborhood matching for renters aged 22–35, groups of 4–6, free public venues (parks, plazas, POPS, community gardens, NYPL libraries), group chat, and follow-up meetup offers. Drop building invite codes.
- **Cost & activity budget (Member 1 assignment vs Spec + Adjustments):** Assignment mentions "Activity budget" in onboarding and "Expected cost" on Home cards. **Resolution:** Drop both everywhere; display venue type (Park, Plaza, Library, Public Space) and "Free" only where helpful, never dollar amounts.
- **Auth & backend (`AGENTS.md` vs Member 1 assignment vs Adjustments):** `AGENTS.md` specifies Better Auth + Fastify; assignment specifies Supabase; adjustments require a typed mock layer behind one interface with an env flag. **Resolution:** Put all data and auth behind `BoroughBuddyApi` and `AuthAdapter` interfaces switched by `EXPO_PUBLIC_API_MODE=mock|remote`. Use `expo-secure-store` for session tokens and `AsyncStorage` for mock persistence. Zero hardcoded Supabase or Fastify internals in UI screens so Member 2 can plug in the real backend cleanly.
- **Shared contracts & workspace (`AGENTS.md` + Assignment vs current repo):** Neither `packages/contracts` nor `docs/api-contracts.md` exists, and Member 1 owns `apps/mobile/` only. **Resolution:** Keep all files strictly inside `apps/mobile/` so it runs standalone (`cd apps/mobile && pnpm install && pnpm start`). Define temporary Zod schemas in `apps/mobile/src/api/contracts.ts` marked `TEMPORARY` for team alignment.
- **Home Accept/Decline vs Member 4 RSVP ownership:** Assignment puts Accept/Decline actions on Home meetup cards while Member 4 owns event details and RSVP. **Resolution:** Home renders `MeetupCard` with explicit user-initiated `onAccept`/`onDecline` callbacks (never auto-accepted) wired to the shared API interface for demo completeness, while tapping the card opens Member 4's pluggable `/events/[id]` screen.
- **Age eligibility (`AGENTS.md` 18+ vs Spec 22–35):** **Resolution:** Onboarding collects first name plus an explicit 22–35 pilot eligibility confirmation. Exact age is never shown in UI, cards, or logs.
- **Recurring gatherings (`AGENTS.md` out of scope vs Spec + Assignment):** **Resolution:** Follow the Spec — support "Groups that clicked" follow-up meetup offers on Home and a `Groups` tab shell for established groups.
- **Implementation timing ("implement now" in assignment vs "Don't write code yet"):** **Resolution:** Stop after planning for approval before scaffolding or writing application code.
- **Turning invitations off (consent screen promise vs `UserProfileSchema`, Phase 5):** The consent screen promises users can turn invitations off at any time, but the schema rejected `meetupInviteConsent: false` on completed profiles. **Resolution (approved by the user):** completed profiles may have `meetupInviteConsent: false` (invitations paused); consent is still required to *finish* onboarding — enforced by `consentStepSchema` and by the backend rejecting the update that first sets `onboardingCompleted: true` without consent. Profile has a "Meetup invitations" switch; Home shows "Invitations are paused" instead of "Not enough people nearby yet".
- **After an account deletion request (Phase 5):** The contract only returns `{ status: 'received', referenceId }`. **Resolution (approved by the user):** show the confirmation with the reference ID, stay signed in, change no data. What happens next is Member 2's backend decision.

## Architecture & Ownership Map

```mermaid
flowchart TB
  subgraph m1 [Member 1 Owned: apps/mobile]
    Shell["Expo Router Shell + 4 Tabs"]
    UI["Design System: src/components + src/theme"]
    Onb["Onboarding Flow: 1 Question/Screen"]
    Home["Home Tab: Pending, Upcoming, Follow-up, Empty State"]
    Prof["Profile & Settings Tab"]
    ApiIface["src/api/client.ts + contracts.ts (TEMPORARY)"]
  end

  subgraph adapters [Swappable Backend Adapters]
    Mock["mockClient.ts (6 East Village Demo Users + AsyncStorage)"]
    Remote["remoteClient.ts (Member 2 Real Backend / Supabase Stub)"]
  end

  subgraph plugs [Placeholder Plug-in Routes for Teammates]
    M2["Member 2: Auth & Account Safety Endpoints"]
    M3["Member 3: Groups / Matching Slot (/groups)"]
    M4["Member 4: Event Details & RSVP (/events/[id])"]
    M5["Member 5: Venue Details (/venues/[id])"]
    M6["Member 6: Messages, Chat, Notifications, Feedback"]
  end

  Shell --> Onb
  Shell --> Home
  Shell --> Prof
  Shell --> plugs
  Home --> UI
  Onb --> UI
  Prof --> UI
  plugs --> UI
  Home --> ApiIface
  Onb --> ApiIface
  Prof --> ApiIface
  ApiIface -->|"EXPO_PUBLIC_API_MODE=mock"| Mock
  ApiIface -->|"EXPO_PUBLIC_API_MODE=remote"| Remote
  Remote -.-> M2
```

## Temporary Shared Contracts (`apps/mobile/src/api/contracts.ts`)

Every schema below will be defined with Zod, exported with inferred TypeScript types, and marked `// TEMPORARY: hoist to packages/contracts once shared workspace exists` so they can be shared directly with Members 2–6:

- **Enums & Primitives:**
  - `NeighborhoodAreaSchema`: East Village sub-areas only (`alphabet_city`, `tompkins_square`, `st_marks`, `astor_place`, `cooper_square`, `east_village_north`) — never street addresses or coordinates.
  - `InterestTagSchema`: curated pilot taxonomy (`coffee_walks`, `books_reading`, `running_walking`, `board_games`, `photography`, `live_music`, `art_museums`, `food_cooking`, `parks_gardens`, `trivia_puzzles`, `film_cinema`, `crafts_diy`).
  - `AvailabilitySlotSchema`: `{ day: 'mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun', block: 'morning'|'afternoon'|'evening' }`.
  - `VenueTypeSchema`: `'park' | 'plaza' | 'pops' | 'community_garden' | 'library' | 'public_space'`.
  - `IndoorOutdoorPrefSchema`: `'indoor' | 'outdoor' | 'either'`.
  - `RsvpStatusSchema`: `'pending' | 'accepted' | 'declined'`.
  - `MeetupStatusSchema`: `'proposed' | 'confirmed' | 'completed' | 'cancelled'`.
- **Entities (Privacy-safe shapes):**
  - `AuthSessionSchema`: `{ accessToken: string, userId: string, email: string }`.
  - `UserProfileSchema` (self-only — never returned for other users): `{ id, firstName, ageEligible22To35: boolean, area: NeighborhoodArea, interests: InterestTag[], availability: AvailabilitySlot[], preferredGroupSize: 4|5|6, maxWalkMinutes: 5|10|15|20, indoorOutdoor: IndoorOutdoorPref, meetupInviteConsent: boolean, notificationsEnabled: boolean, onboardingCompleted: boolean }`. `meetupInviteConsent` may be `false` after onboarding (invitations paused) but must be `true` when onboarding completes.
  - `UpdateProfileInputSchema`: partial/full Zod schema for onboarding completion and profile editing.
  - `PublicMemberSummarySchema` (what other group members see — zero PII): `{ id, firstName, sharedInterests: InterestTag[] }` (no home area, no coordinates, no age, no availability, no feedback).
  - `PublicVenueSummarySchema`: `{ id, name, type: VenueType, neighborhoodLabel: string, approxWalkMinutes: number, isIndoor: boolean, accessibilityNote?: string }` (public venue info only).
  - `MeetupProposalSchema`: `{ id, groupId, title, activitySummary, icebreakers: string[], venue: PublicVenueSummary, startsAtIso: string, endsAtIso: string, timezone: 'America/New_York', confirmedCount: number, groupSizeTarget: number, userRsvpStatus: RsvpStatus, status: MeetupStatus, isFollowUpOffer: boolean }`.
  - `GroupSummarySchema`: `{ id, name, members: PublicMemberSummary[], sharedInterests: InterestTag[], meetupsCompletedCount: number, nextMeetupId?: string, hasUnreadMessages: boolean }`.
  - `HomeFeedResponseSchema`: `{ matchPoolStatus: 'ready' | 'not_enough_nearby', pendingInvitations: MeetupProposal[], upcomingMeetups: MeetupProposal[], followUpSuggestions: MeetupProposal[] }`.
  - `SafetyActionRequestSchema`: discriminated union for `block_user`, `report_issue`, and `request_account_deletion` (entry points coordinated with Member 2).
- **API Interface (`BoroughBuddyApi` in `apps/mobile/src/api/client.ts`):**
  - `getMe()`, `updateProfile(input)`, `getHomeFeed()`, `respondToMeetup(meetupId, decision: 'accepted'|'declined')`, `getGroups()`, `getMeetupById(id)` (stub for Member 4), `getVenueById(id)` (stub for Member 5), `submitSafetyAction(payload)` (stub for Member 2).

## Phased Implementation Checklist

Each phase leaves `apps/mobile/` runnable on Expo Go / simulator and ends at a clean Conventional Commit point.

### Phase 1 — Standalone Expo Scaffold, Theme Tokens & Core UI Kit
- [x] Scaffold `apps/mobile/` standalone with Expo (managed), Expo Router, TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), ESLint/Prettier, Jest + React Native Testing Library, TanStack Query, React Hook Form, Zod, `expo-secure-store`, `AsyncStorage`, and `date-fns-tz`.
- [x] Add `apps/mobile/.env.example` and Zod-validated `apps/mobile/src/config/env.ts` (`EXPO_PUBLIC_API_MODE=mock`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_DEMO_EMPTY_NEARBY=false`).
- [x] Build welcoming, minimal design tokens in `apps/mobile/src/theme/tokens.ts` (warm stone/cream surfaces, deep borough teal/terracotta accents, readable type scale, spacing & radii — no clutter or heavy gradients).
- [x] Build reusable UI primitives in `apps/mobile/src/components/`: `Screen`, `Button`, `Card`, `Badge`, `Chip`, `TextField`, `SectionHeader`, `SwitchRow`, `AvatarStack` (initials only), `LoadingState`, `EmptyState`, `ErrorState`, and `FeaturePlaceholder`.
- **Runnable check:** `cd apps/mobile && pnpm typecheck && pnpm start` renders a component showcase / shell screen cleanly.
- **Commit:** `feat(mobile): scaffold standalone expo app with theme tokens and ui primitives`

### Phase 2 — Temporary Zod Contracts, Swappable API Layer & Auth State
- [x] Create `apps/mobile/src/api/contracts.ts` with all temporary Zod schemas listed above, plus privacy-safe logger utility `apps/mobile/src/utils/logger.ts` (never logs PII/location/availability) and `apps/mobile/src/utils/dates.ts` (formats dates strictly in `America/New_York`).
- [x] Create `apps/mobile/src/api/mockData.ts` containing:
  - Six made-up East Village test accounts (`Maya`, `Devon`, `Priya`, `Lucas`, `Hannah`, `Kenji`) with distinct interests/availability.
  - Real East Village public venues across required types: parks (`Tompkins Square Park`, `Stuyvesant Square Park`), plazas (`Astor Place Plaza`, `Cooper Triangle`), POPS (`51 Astor Place Plaza`), GreenThumb gardens (`6BC Botanical Garden`, `La Plaza Cultural`), and NYPL library (`Tompkins Square Library`).
  - Two small groups (4–6 members), pending meetup invitations, an upcoming confirmed meetup, and a follow-up suggestion for a group that clicked.
- [x] Implement `apps/mobile/src/api/mockClient.ts` (persists profile, onboarding state, and RSVPs via `AsyncStorage`, supports toggling `"not_enough_nearby"` empty state and simulated error state for QA) and `apps/mobile/src/api/remoteClient.ts` (HTTP adapter stub behind `BoroughBuddyApi`).
- [x] Build `apps/mobile/src/auth/AuthContext.tsx` (token stored in `expo-secure-store`, demo persona sign-in / fresh-user sign-up switcher on `apps/mobile/app/(auth)/sign-in.tsx`) and TanStack Query hooks in `apps/mobile/src/api/queries.ts`.
- **Runnable check:** Sign in as any of the 6 demo residents or a brand-new user; session persists across reloads; contract validation unit tests pass.
- **Commit:** `feat(mobile): add temporary api contracts, mock backend adapter, and auth context`

### Phase 3 — One-Question-Per-Screen Onboarding Flow
- [x] Implement `apps/mobile/app/(onboarding)/` with a shared progress header, draft state context, and React Hook Form + Zod validation across 8 short, single-question screens:
  1. `identity.tsx`: First name + explicit 22–35 age eligibility check.
  2. `neighborhood.tsx`: Rough East Village area selector (with clear reassurance that exact address/GPS is never collected or shown).
  3. `interests.tsx`: Multi-select interest chips (min 2).
  4. `availability.tsx`: Weekly day × time-block picker (marked private).
  5. `group-size.tsx`: Preferred group size (4, 5, or 6).
  6. `walking-distance.tsx`: Max walking time (5, 10, 15, or 20 min).
  7. `environment.tsx`: Indoor / outdoor / either preference.
  8. `consent.tsx`: Explicit opt-in consent to receive meetup invitations + privacy commitments (never auto-RSVP, public venues only).
- [x] Wire root layout (`apps/mobile/app/_layout.tsx`) to gate authenticated users into onboarding until `onboardingCompleted === true`, persisting selections across reloads.
- **Runnable check:** New user completes onboarding start-to-finish, reloads app, and lands directly in the main tabs with saved preferences.
- **Commit:** `feat(mobile): implement one-question-per-screen onboarding with zod validation`

### Phase 4 — 4-Tab Navigation, Home Screen & Teammate Plug-in Routes
- [x] Build 4-tab layout in `apps/mobile/app/(tabs)/_layout.tsx`: `Home`, `Groups`, `Messages`, `Profile`.
- [x] Build domain cards in `apps/mobile/src/components/`: `MeetupCard` (activity, venue name/type, `America/New_York` date/time, approx walk time, confirmed participant count, explicit Accept/Decline buttons — zero cost fields) and `GroupCard` (group name, first-name initials stack, shared interests).
- [x] Build `apps/mobile/app/(tabs)/index.tsx` (Home):
  - Prioritizes actionable sections: Pending Invitations (explicit Accept/Decline), Upcoming Confirmed Meetups, and Follow-Up Gathering Suggestions.
  - Handles loading, pull-to-refresh, error retry, and the clear `"Not enough people nearby yet"` empty state (never shows fabricated matches).
  - Includes a subtle dev-only toggle in mock mode to preview the `"not_enough_nearby"` state during demo/QA.
- [x] Build clean plug-in shells & placeholder routes with documented prop/route contracts for teammates (without implementing their business logic):
  - `apps/mobile/app/(tabs)/groups.tsx` (Groups list shell + Member 3 matching plug-in slot).
  - `apps/mobile/app/(tabs)/messages.tsx` and `apps/mobile/app/messages/[groupId].tsx` (Member 6 messaging placeholders).
  - `apps/mobile/app/events/[id].tsx` (Member 4 event details & RSVP placeholder receiving `id`).
  - `apps/mobile/app/venues/[id].tsx` (Member 5 venue details placeholder receiving `id`).
  - `apps/mobile/app/feedback/[eventId].tsx` and `apps/mobile/app/notifications.tsx` (Member 6 feedback & notifications placeholders).
- **Runnable check:** Every tab and detail route navigates cleanly, Accept/Decline updates Home state explicitly, and empty/error states render cleanly.
- **Commit:** `feat(mobile): build four-tab shell, home screen, and teammate placeholder routes`

### Phase 5 — Profile, Settings, Privacy/Safety Controls, Tests & Integration Docs
- [x] Build `apps/mobile/app/(tabs)/profile.tsx` and sub-sections/sheets so users can view and edit:
  - Rough East Village area, interests, weekly availability, preferred group size, walking distance, indoor/outdoor preference, and meetup/notification preferences (persisted via `updateProfile`).
  - Privacy & safety entry points: privacy summary ("what others can and cannot see"), Block someone, Report an issue, and Delete account confirmation modal wired to `submitSafetyAction` (ready for Member 2's backend).
  - Sign out & (in mock mode only) quick demo account switcher + "Reset demo data" + "Preview empty neighborhood state" for hackathon demo rehearsals.
- [x] Add automated test suite (`apps/mobile/src/__tests__/`):
  - Contract & privacy tests (verifying mock payloads never leak home coordinates, ages, others' availability, or feedback).
  - Component/screen tests (onboarding validation & completion, Home Accept/Decline + `"not enough people nearby yet"` empty state, Profile edits persistence).
- [x] Write `apps/mobile/README.md` documenting local & physical-device setup (Expo Go), env flags, temporary contracts to move to `packages/contracts`, teammate plug-in guide (Members 2–6), and explicit assumptions/unfinished work.
- **Runnable check:** `pnpm lint`, `pnpm typecheck`, `pnpm test` all pass; full end-to-end walkthrough verified on Expo Go.
- **Commit:** `feat(mobile): add profile settings, safety controls, tests, and team integration docs`

## Privacy & Spec Guardrails Verified Throughout

- No home addresses, GPS coordinates, ages, other users' availability, or feedback comments appear in UI, mock public payloads, or logs.
- Invitations are never auto-accepted; state changes only on explicit user tap.
- All dates render in `America/New_York` via `date-fns-tz`, never raw device timezone assumptions.
- Zero modifications outside `apps/mobile/` so other teammates' directories remain untouched.

## Handoff notes (after Phase 5)

Teammate-facing setup, env flags, contracts and the plug-in guide are in [`README.md`](./README.md). These notes are for whoever continues Member 1's work.

**Where things live**
- `app/`: routes only. `_layout.tsx` holds the providers and nested `Stack.Protected` guards: signed out → `(auth)`; signed in but `me.onboardingCompleted` false → `(onboarding)`; onboarded → `(tabs)` plus the detail routes. It shows a loading screen while `useMe()` is pending and an error + sign-out + demo-tools screen if it fails. `(auth)/sign-in.tsx`; `(onboarding)/*.tsx` are the 8 steps (URLs `/identity` … `/consent`).
- `app/(tabs)/`: `_layout.tsx` (JS tabs from `expo-router/js-tabs`), `index.tsx` Home (`/`), `groups.tsx`, `messages.tsx`, `profile.tsx` (composes the `src/profile/` sections, Sign out, `DemoAccountSwitcher`, `<DemoToolsPanel showRoutePreviews />`).
- `src/profile/`: `EditableSection.tsx` (card with summary ↔ editor, Save/Cancel; `useSectionSave()` wraps `useUpdateProfile`), `PreferenceSections.tsx` (area, interests, availability, group size, walking distance, indoor/outdoor — each validates with its onboarding step schema and reuses the step's chip picker), `InvitationSettings.tsx` (invitations + notifications switches, saved on flip), `PrivacySummary.tsx` ("what your group can see / what no one else can see"), `SafetyControls.tsx` (Block someone, Report an issue, Delete account modal — all via `useSubmitSafetyAction`, confirmations show the returned `referenceId`).
- `src/dev/DemoAccountSwitcher.tsx`: mock-only chips to switch demo resident (`signInAsDemo`); renders nothing in remote mode.
- `src/testing/renderApp.tsx`: screen-test helper that renders the real `app/` routes (`ExpoRoot` + `getMockContext('./app')`), signs in through the mock adapter, and simulates reloads. Lives outside `__tests__/` so Jest doesn't run it as a suite.
- Teammate placeholders, each a `FeaturePlaceholder` with its route contract in a file-level doc comment: `events/[id].tsx` (Member 4), `venues/[id].tsx` (Member 5), `messages/[groupId].tsx`, `feedback/[eventId].tsx`, `notifications.tsx` (Member 6). Member 3's matching slot sits at the bottom of `(tabs)/groups.tsx`. These use the root Stack header (`detailOptions` in `_layout.tsx`); tabs hide it.
- `src/navigation/routes.ts`: href builders for every route (`routes.event(id)`, `routes.groupChat(groupId)`, …) plus `singleParam()`. Navigate with these, not hand-written paths. `/events/[id]` matches the `boroughbuddy://events/:id` deep link in `AGENTS.md`.
- `src/dev/DemoToolsPanel.tsx`: collapsed "Demo tools" button (mock mode only) with the empty-neighborhood and simulated-error switches, Reset demo data, and links to placeholder routes that have no in-app entry yet. Lives at the bottom of Profile and on the root error screen.
- `src/onboarding/`: `steps.ts` (step order, hrefs, per-step Zod schemas built from contract field schemas, pure resume logic), `OnboardingContext.tsx` (`OnboardingProvider` resumes once on mount; `useOnboardingStep(step)` returns `{ profile, save, saving, error }`), `OnboardingFrame.tsx` (progress header, Back, Sign out, title, Continue — composed from existing primitives).
- `src/components/`: UI primitives plus the `MeetupCard` and `GroupCard` domain cards, all exported from `index.ts` (import from `@/components`). `StateViews.tsx` holds Loading/Empty/Error.
- `src/theme/tokens.ts`: colors, spacing, radii, typography, shadows, `touchTarget`. `src/config/env.ts`: Zod-validated `EXPO_PUBLIC_*`.
- `src/api/`: `contracts.ts` (Zod schemas, types, display labels), `client.ts` (interfaces + mock/remote switch), `mockData.ts` (seed), `mockDb.ts` (AsyncStorage), `mockClient.ts`, `remoteClient.ts`, `queries.ts` (hooks), `errors.ts` (`ApiError`).
- `src/auth/`: `AuthContext.tsx` (`useAuth`, `useApi`; signs out automatically when a query or mutation for the current user fails with `unauthorized`, and sets `sessionExpired` so sign-in shows "You’ve been signed out"), `tokenStorage.ts`. `src/utils/`: `dates.ts`, `logger.ts`. Tests: `src/__tests__/`.

**Conventions**
- `@/` maps to `src/`. Components are PascalCase files with named exports; route files are kebab-case with default exports.
- Screens are composed from `Screen` + existing primitives + `StyleSheet` using tokens only. No hex values or new primitives in screens.
- Screens never import `mockClient`/`remoteClient` directly; they use the hooks in `queries.ts`. Query keys are scoped by user ID.
- Forms use React Hook Form + `zodResolver` + `Controller` around `TextField` (see `sign-in.tsx`).
- Show errors with `userMessageFor(error)`. Log with `logger` only; never log PII. Format dates with `utils/dates.ts`, never `toLocaleString`.
- Seed data is made up; public payloads must pass the strict schemas. Mock mode adds 350ms latency so loading states show.

**Known bugs / shortcuts**
- Typed routes are generated into gitignored `.expo/`: a fresh clone needs one `pnpm start` before `pnpm typecheck`.
- Mock data is persisted on first launch with dates relative to that moment. After editing `mockData.ts` or a few days, tap "Reset demo data" (Profile → Demo tools). Existing installs still hold the pre-Phase 4 seed titles until reset.
- Web stores the auth token in AsyncStorage (secure-store has no web support). Not yet tested on a device or in Expo Go, so Phase 5's "verified on Expo Go" runnable check is still open; Phases 4–5 were verified on web only (desktop and a 390×844 phone viewport).
- The simulated error takes ~3s to show because of 2 query retries. If a refresh fails while Home already has data, Home shows "Couldn’t refresh" above the last data instead of replacing it.
- Mock IDs and tokens are not UUIDv7 or cryptographically random. `approxWalkMinutes` is per venue, not per user. `getGroups` ignores the empty-neighborhood toggle, so Groups/Messages still list groups while Home previews the empty state.
- Tabs are text-only: no icon set is installed (`@expo/vector-icons` isn't a dependency). `tabBarBadge` attaches to the icon, so it won't show until icons exist; unread chats show as a "New" badge on the Messages rows instead.
- `MeetupCard` isn't pressable as a whole (a pressable container hides Accept/Decline from iOS screen readers). Details open from its "View details" button and the venue line opens `/venues/[id]`. This refines the Conflict Resolution Log's "tapping the card opens `/events/[id]`".
- `/feedback/[eventId]` has no product entry point yet (intended: Member 6's feedback-request notification); in mock mode it's reachable from Profile → Demo tools.
- Metro's file watcher (no `@parcel/watcher`) once missed edits in `app/(tabs)/` and kept serving the old file; restart with `pnpm start --clear` if a change doesn't show up.
- Resetting demo data deletes accounts created during the demo; a signed-in non-demo user is now signed out automatically (see `AuthContext`). `remoteClient` maps both 401 and 403 to `unauthorized`, so a 403 on a single resource would also sign the user out — Member 2 should keep 403 for "session no longer valid" or we should split the codes.
- 8 venues vs. the spec's 15–25; Stuyvesant Square Park is just outside the East Village. Remote endpoint paths are unconfirmed (Member 2).
- Local `pnpm-workspace.yaml` (declines the `@parcel/watcher` build) should move to the root workspace when one exists.
- Onboarding saves each step to the profile on Continue; choices made on a step but not yet continued are lost on reload. The resume pointer (`bb.onboarding.lastStep.{userId}`, step name only) lives in AsyncStorage on the device, not the backend, so a second device restarts at the first missing required step (or step 1).
- Single-choice questions (area, group size, walk time, indoor/outdoor) reuse `Chip`, so screen readers announce them as checkboxes, not radio buttons.
- Profile editors duplicate the onboarding step screens' chip pickers (same schemas, labels and testIDs) instead of sharing components, to keep Phase 3 files untouched. If they drift, extract shared pickers used by both.
- Safety actions in the mock are recorded and acknowledged only: a block adds to the resident's private `blockedUserIds` but doesn't change groups or matching; every action (block, report, deletion request) is logged in `safetyActions` with its reference ID and nothing else happens. The block list in Profile only remembers blocks made on that screen (the contract has no "list my blocks" call). Group names such as "Alphabet City Photo Walkers" can hint at a neighborhood; they're seed data, not anyone's home area.
- Pausing invitations hides the whole mock Home feed, including meetups already accepted (open product question). Groups/Messages still list the user's groups.
- Switching demo residents lands on Home: the root layout shows its loading screen while the new user's profile loads, which remounts the navigator.
- Screen tests: expo-router's `renderRouter` turns on fake timers, which stalls the mock API's `setTimeout` and React Query, so `renderApp` renders `ExpoRoot` itself with a synchronous `linking.getInitialURL`. `jest.setup.ts` mocks secure-store (in memory) and safe-area, and sets React Query `gcTime: Infinity` so Jest can exit. `simulateReload()` must be awaited — unmounting inside an open `act()` scope leaves the next test rendering nothing.

**Phase 3 additions to reuse**
- Display labels in `contracts.ts`: `dayLabels`, `timeBlockLabels`, `indoorOutdoorLabels` (alongside `interestLabels`, `neighborhoodAreaLabels`, `venueTypeLabels`).
- `Chip` now takes an optional `accessibilityLabel` for chips whose visible label is ambiguous (e.g. "Monday Morning").
- Profile editing in Phase 5 can reuse the per-step schemas in `src/onboarding/steps.ts` and the chip/switch patterns in the step screens.

**Phase 4 additions to reuse**
- Seed meetups are pinned to weekdays every group member is free (Tompkins crew: Sunday mornings; photo walkers: Saturday afternoons) via `nextWeekdayDateKey()` in `utils/dates.ts`, so titles can name the day. `contracts.test.ts` checks title weekdays and member availability for a seed on each day of the week.
- Home RSVPs go through `useRespondToMeetup()` only from the Accept/Decline taps; the mutation invalidates the feed, so accepted invitations move to Upcoming and declined ones disappear.
- Completing consent sets `onboardingCompleted: true` and `meetupInviteConsent: true`; the mock Home feed stays empty without both, so freshly onboarded users see "Not enough people nearby yet" (they aren't in any seed group).

**Phase 5 additions to reuse**
- Contract change (approved): completed profiles may set `meetupInviteConsent: false`; the mock rejects the update that first completes onboarding without consent. Home shows `feed-paused` ("Invitations are paused") when `me.meetupInviteConsent` is false.
- `reportCategoryLabels` in `contracts.ts`; `colors.scrim` token for modal backdrops.
- Profile testIDs: `profile-{area|interests|availability|group-size|walk|environment}` with `-edit|-save|-cancel|-summary`; `profile-invite-consent`, `profile-notifications`; `safety-block-open`, `block-{userId}[-start|-confirm]`, `safety-report-open`, `report-category-{category}`, `report-details`, `report-submit`, `safety-delete-open`, `delete-dialog|confirm|cancel|close`; `switch-to-{userId}`; `session-expired` on sign-in. Onboarding pickers keep their Phase 3 testIDs (`area-*`, `interest-*`, `slot-{day}-{block}`, `walk-*`, …).
- Test suites: `privacy.test.ts` (mock payloads + log redaction), `onboarding.screen.test.tsx`, `home.screen.test.tsx`, `profile.screen.test.tsx` (81 tests in total).

**Next up**
- Run the full walkthrough in Expo Go on a phone (the last open Phase 5 check).
- Member 2: confirm endpoint paths, the consent-on-completion rule, what happens after a deletion request, and the 401/403 split.
- Decide whether accepted meetups stay on Home while invitations are paused.
