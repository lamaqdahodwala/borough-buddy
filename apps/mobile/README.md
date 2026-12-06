# Borough Buddy — mobile app

Expo (managed) + Expo Router app for the East Village pilot: sign-up, one-question-per-screen
onboarding, Home with meetup invitations, Groups/Messages shells, and Profile with preferences,
privacy and safety controls. It runs standalone against a typed mock backend, and switches to a
real API with one env flag.

Plan, conflict log and handoff notes: [`PLAN.md`](./PLAN.md). Product and engineering rules:
[`../../AGENTS.md`](../../AGENTS.md) (where it conflicts with the hackathon spec, `PLAN.md`'s
Conflict Resolution Log wins).

## Setup

Requires Node 22 and pnpm.

```bash
cd apps/mobile
pnpm install
cp .env.example .env.local   # optional; defaults to mock mode
pnpm start                   # Expo dev server (press w for web, or scan the QR code)
```

A fresh clone needs one `pnpm start` before `pnpm typecheck`: typed routes are generated into the
gitignored `.expo/` folder.

| Command                                  | What it does                                           |
| ---------------------------------------- | ------------------------------------------------------ |
| `pnpm start`                             | Expo dev server (`--clear` if an edit doesn't show up) |
| `pnpm web` / `pnpm ios` / `pnpm android` | Start and open a target                                |
| `pnpm typecheck`                         | `tsc --noEmit` (strict, `noUncheckedIndexedAccess`)    |
| `pnpm lint`                              | ESLint (`eslint-config-expo` + Prettier)               |
| `pnpm test`                              | Jest + React Native Testing Library                    |
| `pnpm format` / `pnpm format:check`      | Prettier                                               |

### Running on a phone with Expo Go

1. Install **Expo Go** from the App Store or Play Store. Its SDK must match the app's Expo SDK
   (`expo` in `package.json`).
2. Put the phone and computer on the same Wi-Fi network and run `pnpm start`.
3. Scan the QR code (iOS: Camera app; Android: Expo Go). If the network blocks LAN traffic, use
   `pnpm start --tunnel`.

Everything in mock mode runs on the device; no backend or API keys are needed. On native the
session token lives in `expo-secure-store`; on web it falls back to AsyncStorage.

## Environment flags

Only `EXPO_PUBLIC_*` values are bundled, so never put secrets in them. They're validated with Zod
in `src/config/env.ts`; the app refuses to start with an invalid combination.

| Flag                            | Default | Meaning                                                                                                                          |
| ------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_API_MODE`          | `mock`  | `mock` = local demo backend with six made-up residents, persisted in AsyncStorage. `remote` = HTTP API at `EXPO_PUBLIC_API_URL`. |
| `EXPO_PUBLIC_API_URL`           | —       | Required when `EXPO_PUBLIC_API_MODE=remote`.                                                                                     |
| `EXPO_PUBLIC_DEMO_EMPTY_NEARBY` | `false` | Mock mode: force Home's "Not enough people nearby yet" state. The same switch is available at runtime in Profile → Demo tools.   |

### Demo rehearsal (mock mode)

- **Sign-in screen:** tap one of the six demo residents (Maya, Devon, Priya, Lucas, Hannah, Kenji)
  or enter any email to sign up as a new neighbor. No code is needed in mock mode.
- **Profile → Switch demo resident:** jump between demo residents without signing out.
- **Profile → Demo tools:** preview the empty neighborhood, simulate a server error, reset demo
  data (re-seeds meetups and RSVPs; accounts created during the demo are removed, and if you're
  signed in as one you're signed out), and open placeholder routes that have no in-app entry yet.
- Meetup dates are seeded relative to the first launch. After a few days, tap **Reset demo data**.

## Project layout

```
app/                     Expo Router routes only (file = URL)
  _layout.tsx            Providers + auth/onboarding guards (Stack.Protected)
  (auth)/sign-in.tsx     Email sign-in/up + demo residents
  (onboarding)/*.tsx     8 single-question steps: /identity … /consent
  (tabs)/                Home (/), Groups, Messages, Profile
  events/ venues/ messages/ feedback/ notifications.tsx   Teammate placeholders
src/
  api/                   contracts.ts (TEMPORARY Zod contracts), client.ts (interfaces + mode switch),
                         mockClient/mockData/mockDb, remoteClient.ts, queries.ts (TanStack Query hooks)
  auth/                  AuthContext (useAuth, useApi), tokenStorage
  components/            UI primitives + MeetupCard, GroupCard (import from '@/components')
  onboarding/            steps.ts (step order + per-step Zod schemas), OnboardingContext, OnboardingFrame
  profile/               Profile sections: preferences, invitations, privacy summary, safety controls
  dev/                   Mock-only DemoToolsPanel and DemoAccountSwitcher
  navigation/routes.ts   Href builders for every route
  theme/tokens.ts        Colors, spacing, radii, type scale
  utils/                 dates.ts (America/New_York), logger.ts (PII-redacting)
  testing/renderApp.tsx  Test helper: renders the real app/ routes with the mock backend
  __tests__/             Jest suites
```

Conventions: screens use `Screen` + primitives + theme tokens (no hex values), data comes only from
the hooks in `src/api/queries.ts` (never import `mockClient`/`remoteClient` in a screen), forms use
React Hook Form + `zodResolver`, dates go through `src/utils/dates.ts`, and logging goes through
`logger` (never PII).

## Temporary contracts (move to `packages/contracts`)

`src/api/contracts.ts` holds the mobile app's proposal for the shared API contract. Every schema is
marked `TEMPORARY` and should move to `packages/contracts` once the monorepo workspace exists, so
the API (Member 2) and the app share one source of truth.

| Schema                                           | Notes                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UserProfileSchema` / `UpdateProfileInputSchema` | Self only, never returned for other users. Completed profiles require name, 22–35 confirmation, area, ≥2 interests and ≥1 free time. `meetupInviteConsent` can be turned off after onboarding (invitations paused); the backend must reject the update that first sets `onboardingCompleted: true` unless consent is `true`. |
| `PublicMemberSummarySchema`                      | What group members see: `id`, `firstName`, `sharedInterests`. Strict — any extra field fails.                                                                                                                                                                                                                                |
| `PublicVenueSummarySchema`                       | Public venue info only; no coordinates; venues are always free.                                                                                                                                                                                                                                                              |
| `MeetupProposalSchema`                           | `America/New_York` timezone, `confirmedCount` (a count, never names), `userRsvpStatus`, `isFollowUpOffer`. No cost fields.                                                                                                                                                                                                   |
| `GroupSummarySchema`                             | 4–6 members, first names + shared interests.                                                                                                                                                                                                                                                                                 |
| `HomeFeedResponseSchema`                         | `matchPoolStatus: 'ready' \| 'not_enough_nearby'` plus pending / upcoming / follow-up lists.                                                                                                                                                                                                                                 |
| `SafetyActionRequestSchema`                      | `block_user` · `report_issue` (category + details) · `request_account_deletion` (`confirm: true`). Response is only `{ status: 'received', referenceId }`.                                                                                                                                                                   |

Proposed REST paths live in `src/api/remoteClient.ts` (`/me`, `/me/profile`, `/me/home`,
`/me/groups`, `/meetups/:id`, `/meetups/:id/rsvp`, `/venues/:id`, `/me/safety-actions`, Better
Auth email OTP under `/api/auth/*`). They are unconfirmed until Member 2 signs off.

## Teammate plug-in guide

Navigate with the builders in `src/navigation/routes.ts`, never hand-written paths, so a route can
be renamed in one place. Route params are opaque IDs from the contracts; never put PII in a URL.
Each placeholder below is a `FeaturePlaceholder` with its contract in a file-level doc comment.
Replace the placeholder and keep the route and params.

| Owner                            | Route / file                                                        | Builder                                        | Params                                             | Data available                                                         | Rules                                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Member 2 — auth & account safety | `src/api/remoteClient.ts`, `src/auth/AuthContext.tsx`               | —                                              | —                                                  | `AuthAdapter` (email OTP, restore, sign out); `submitSafetyAction`     | Implement the `BoroughBuddyApi` endpoints. Profile already calls `useSubmitSafetyAction()` for block / report / deletion and shows the returned `referenceId`. A `401`/`403` on any query signs the user out automatically. |
| Member 3 — groups & matching     | `app/(tabs)/groups.tsx` (slot below the list)                       | `routes.groups`                                | —                                                  | `useGroups()` → `GroupSummary[]`; `useHomeFeed().data.matchPoolStatus` | Explain matches without showing anyone's area, age or schedule.                                                                                                                                                             |
| Member 4 — event details & RSVP  | `app/events/[id].tsx`                                               | `routes.event(id)`                             | `id: MeetupProposal['id']`                         | `useMeetup(id)`; `useRespondToMeetup()` (refreshes Home and Groups)    | RSVP only on an explicit tap; never accept on the user's behalf. Opened from MeetupCard's "View details".                                                                                                                   |
| Member 5 — venue details         | `app/venues/[id].tsx`                                               | `routes.venue(id)`                             | `id: PublicVenueSummary['id']`                     | `useVenue(id)`                                                         | Public venue info only; show "Free", never prices. Opened from MeetupCard's venue line.                                                                                                                                     |
| Member 6 — group chat            | `app/(tabs)/messages.tsx` (list slot), `app/messages/[groupId].tsx` | `routes.messages`, `routes.groupChat(groupId)` | `groupId: GroupSummary['id']`                      | `useGroups()` (`hasUnreadMessages`, first names)                       | Group chats only; no direct messages between strangers.                                                                                                                                                                     |
| Member 6 — feedback              | `app/feedback/[eventId].tsx`                                        | `routes.feedback(eventId)`                     | `eventId: MeetupProposal['id']` (completed meetup) | `useMeetup(eventId)`                                                   | Feedback is private: never shown to members or sent to an AI model. Entry point should be the feedback-request notification (mock: Profile → Demo tools).                                                                   |
| Member 6 — notifications         | `app/notifications.tsx`                                             | `routes.notifications`                         | none                                               | —                                                                      | Link with `routes.event` / `routes.groupChat` / `routes.feedback`. Notifications inform only; they never RSVP. Opened from Home's header.                                                                                   |

To add an endpoint: extend the Zod schema in `contracts.ts`, add the method to `BoroughBuddyApi`
in `client.ts`, implement it in both `mockClient.ts` and `remoteClient.ts`, and expose a hook in
`queries.ts` with a user-scoped query key.

## Tests

`pnpm test` runs:

- `contracts.test.ts`, `mockClient.test.ts`, `privacy.test.ts`: contract rules, the mock backend,
  and that no payload about other people contains area, availability, age, email, block lists,
  feedback, coordinates or cost fields.
- `onboarding.test.ts`, `onboarding.screen.test.tsx`: step schemas, resume logic, and the 8 screens
  end to end (validation, completion, reload).
- `home.screen.test.tsx`: Accept/Decline, "Not enough people nearby yet", invitations paused.
- `profile.screen.test.tsx`: edits persisting across a simulated reload, validation, safety
  actions, demo switcher, automatic sign-out after a demo reset.
- `components.test.tsx`, `utils.test.ts`: primitives, cards, env, dates, logger.

Screen tests render the real `app/` routes via `src/testing/renderApp.tsx`, which signs in through
the mock auth adapter and an in-memory secure store (`jest.setup.ts`).

## Assumptions and unfinished work

- **Mock only so far.** The remote adapter is written against proposed endpoints and hasn't been
  run against a real backend. In mock mode, safety actions are recorded and acknowledged only:
  blocking doesn't change matching or groups, and a deletion request doesn't sign out or remove
  data (the contract defines only the "received" response).
- **Pausing invitations** hides the whole Home feed in the mock, including meetups the user had
  already accepted. Whether accepted meetups should stay visible is an open product question.
- **Verified on web only** (desktop and a 390×844 viewport). Not yet run on a device or in Expo Go.
- 8 seeded venues vs the spec's 15–25; Stuyvesant Square Park is just outside the East Village.
- Tabs are text-only (no icon set installed). Single-choice chips are announced as checkboxes.
- Onboarding keeps its resume pointer on the device, not the backend.
- Mock IDs and tokens aren't UUIDv7 or cryptographically random.
- The local `pnpm-workspace.yaml` should move to the root workspace when one exists.
