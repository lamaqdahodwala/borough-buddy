import type { AuthAdapter, BoroughBuddyApi, DemoAccount, MockDevTools } from '@/api/client';
import {
  AuthSessionSchema,
  GroupSummarySchema,
  HomeFeedResponseSchema,
  MeetupProposalSchema,
  PublicVenueSummarySchema,
  RsvpDecisionSchema,
  SafetyActionRequestSchema,
  SafetyActionResponseSchema,
  UpdateProfileInputSchema,
  UserProfileSchema,
  type AuthSession,
  type GroupSummary,
  type HomeFeedResponse,
  type InterestTag,
  type MeetupProposal,
} from '@/api/contracts';
import { ApiError } from '@/api/errors';
import {
  createEmptyProfile,
  MIN_CONFIRMED_ATTENDEES,
  type MockDb,
  type MockGroup,
  type MockMeetup,
  type MockResident,
} from '@/api/mockData';
import { clearMemoryCache, mutateDb, readDb, resetDb } from '@/api/mockDb';
import { env } from '@/config/env';
import { logger } from '@/utils/logger';

const LATENCY_MS = process.env.NODE_ENV === 'test' ? 0 : 350;

const delay = () => new Promise<void>((resolve) => setTimeout(resolve, LATENCY_MS));

function randomId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${random}`;
}

// ---------- Projections: private records -> public contract shapes ----------

function requireResident(db: MockDb, userId: string): MockResident {
  const resident = db.residents[userId];
  if (!resident) throw new ApiError('unauthorized');
  return resident;
}

function requireVenue(db: MockDb, venueId: string) {
  const venue = db.venues.find((v) => v.id === venueId);
  if (!venue) throw new ApiError('not_found');
  return venue;
}

function groupsFor(db: MockDb, userId: string): MockGroup[] {
  return db.groups.filter((g) => g.memberIds.includes(userId));
}

/** Interests held by at least two members of the group. */
function groupSharedInterests(db: MockDb, group: MockGroup): InterestTag[] {
  const counts = new Map<InterestTag, number>();
  for (const memberId of group.memberIds) {
    for (const interest of db.residents[memberId]?.profile.interests ?? []) {
      counts.set(interest, (counts.get(interest) ?? 0) + 1);
    }
  }
  return [...counts.entries()].filter(([, n]) => n >= 2).map(([interest]) => interest);
}

function isActive(meetup: MockMeetup, now: number): boolean {
  return (
    (meetup.status === 'proposed' || meetup.status === 'confirmed') &&
    Date.parse(meetup.startsAtIso) > now
  );
}

function projectMeetup(db: MockDb, meetup: MockMeetup, userId: string): MeetupProposal {
  const group = db.groups.find((g) => g.id === meetup.groupId);
  if (!group) throw new ApiError('not_found');
  const confirmedCount = group.memberIds.filter((id) => meetup.rsvps[id] === 'accepted').length;
  return MeetupProposalSchema.parse({
    id: meetup.id,
    groupId: meetup.groupId,
    title: meetup.title,
    activitySummary: meetup.activitySummary,
    icebreakers: meetup.icebreakers,
    venue: requireVenue(db, meetup.venueId),
    startsAtIso: meetup.startsAtIso,
    endsAtIso: meetup.endsAtIso,
    timezone: 'America/New_York',
    confirmedCount,
    groupSizeTarget: group.memberIds.length,
    userRsvpStatus: meetup.rsvps[userId] ?? 'pending',
    status: meetup.status,
    isFollowUpOffer: meetup.isFollowUpOffer,
  });
}

function projectGroup(db: MockDb, group: MockGroup, viewerId: string): GroupSummary {
  const viewerInterests = new Set(db.residents[viewerId]?.profile.interests ?? []);
  const now = Date.now();
  const nextMeetup = db.meetups
    .filter((m) => m.groupId === group.id && isActive(m, now))
    .sort((a, b) => Date.parse(a.startsAtIso) - Date.parse(b.startsAtIso))[0];

  return GroupSummarySchema.parse({
    id: group.id,
    name: group.name,
    members: group.memberIds.map((memberId) => {
      const profile = db.residents[memberId]?.profile;
      return {
        id: memberId,
        firstName: profile?.firstName || 'Neighbor',
        sharedInterests: (profile?.interests ?? []).filter((i) => viewerInterests.has(i)),
      };
    }),
    sharedInterests: groupSharedInterests(db, group),
    meetupsCompletedCount: db.meetups.filter(
      (m) => m.groupId === group.id && m.status === 'completed',
    ).length,
    nextMeetupId: nextMeetup?.id,
    hasUnreadMessages: group.hasUnreadMessages,
  });
}

function buildHomeFeed(db: MockDb, userId: string): HomeFeedResponse {
  const { profile } = requireResident(db, userId);
  const groupIds = new Set(groupsFor(db, userId).map((g) => g.id));
  const empty: HomeFeedResponse = {
    matchPoolStatus: 'not_enough_nearby',
    pendingInvitations: [],
    upcomingMeetups: [],
    followUpSuggestions: [],
  };

  // Nobody sees groups or invitations without finishing onboarding and opting in.
  const forcedEmpty = env.EXPO_PUBLIC_DEMO_EMPTY_NEARBY || db.dev.forceEmptyNearby;
  if (forcedEmpty || !profile.onboardingCompleted || !profile.meetupInviteConsent) return empty;
  if (groupIds.size === 0) return empty;

  const now = Date.now();
  const meetups = db.meetups
    .filter((m) => groupIds.has(m.groupId) && isActive(m, now))
    .sort((a, b) => Date.parse(a.startsAtIso) - Date.parse(b.startsAtIso))
    .map((m) => projectMeetup(db, m, userId));

  return HomeFeedResponseSchema.parse({
    matchPoolStatus: 'ready',
    pendingInvitations: meetups.filter((m) => !m.isFollowUpOffer && m.userRsvpStatus === 'pending'),
    upcomingMeetups: meetups.filter((m) => m.userRsvpStatus === 'accepted'),
    followUpSuggestions: meetups.filter((m) => m.isFollowUpOffer && m.userRsvpStatus === 'pending'),
  });
}

function findMeetupForMember(db: MockDb, meetupId: string, userId: string): MockMeetup {
  const meetup = db.meetups.find((m) => m.id === meetupId);
  const group = meetup && db.groups.find((g) => g.id === meetup.groupId);
  // Meetups outside the viewer's groups look identical to missing ones.
  if (!meetup || !group?.memberIds.includes(userId)) throw new ApiError('not_found');
  return meetup;
}

// ---------- Data API ----------

export function createMockApi(session: AuthSession): BoroughBuddyApi {
  const userId = session.userId;

  function guard(db: MockDb) {
    if (db.sessions[session.accessToken] !== userId) throw new ApiError('unauthorized');
    if (db.dev.simulateError) throw new ApiError('server');
  }

  async function read<T>(fn: (db: MockDb) => T): Promise<T> {
    await delay();
    const db = await readDb();
    guard(db);
    return fn(db);
  }

  async function write<T>(fn: (db: MockDb) => T): Promise<T> {
    await delay();
    guard(await readDb());
    return mutateDb(fn);
  }

  return {
    getMe: () => read((db) => UserProfileSchema.parse(requireResident(db, userId).profile)),

    updateProfile: (input) => {
      const parsedInput = UpdateProfileInputSchema.safeParse(input);
      if (!parsedInput.success) return Promise.reject(new ApiError('validation'));
      return write((db) => {
        const resident = requireResident(db, userId);
        const next = UserProfileSchema.safeParse({ ...resident.profile, ...parsedInput.data });
        if (!next.success) throw new ApiError('validation');
        const completing = !resident.profile.onboardingCompleted && next.data.onboardingCompleted;
        if (completing && !next.data.meetupInviteConsent) throw new ApiError('validation');
        resident.profile = next.data;
        logger.info('profile.updated', { userId, fields: Object.keys(parsedInput.data).length });
        return next.data;
      });
    },

    getHomeFeed: () => read((db) => buildHomeFeed(db, userId)),

    respondToMeetup: (meetupId, decision) => {
      const parsed = RsvpDecisionSchema.safeParse(decision);
      if (!parsed.success) return Promise.reject(new ApiError('validation'));
      const parsedDecision = parsed.data;
      return write((db) => {
        const meetup = findMeetupForMember(db, meetupId, userId);
        if (!isActive(meetup, Date.now())) throw new ApiError('conflict');
        meetup.rsvps[userId] = parsedDecision;
        const group = db.groups.find((g) => g.id === meetup.groupId);
        const accepted = (group?.memberIds ?? []).filter(
          (id) => meetup.rsvps[id] === 'accepted',
        ).length;
        if (meetup.status === 'proposed' && accepted >= MIN_CONFIRMED_ATTENDEES) {
          meetup.status = 'confirmed';
        }
        logger.info('meetup.rsvp', { userId, meetupId, decision: parsedDecision });
        return projectMeetup(db, meetup, userId);
      });
    },

    getGroups: () =>
      read((db) => groupsFor(db, userId).map((group) => projectGroup(db, group, userId))),

    getMeetupById: (id) =>
      read((db) => projectMeetup(db, findMeetupForMember(db, id, userId), userId)),

    getVenueById: (id) => read((db) => PublicVenueSummarySchema.parse(requireVenue(db, id))),

    submitSafetyAction: (payload) => {
      const parsed = SafetyActionRequestSchema.safeParse(payload);
      if (!parsed.success) return Promise.reject(new ApiError('validation'));
      return write((db) => {
        const action = parsed.data;
        const resident = requireResident(db, userId);
        if (
          action.type === 'block_user' &&
          !resident.blockedUserIds.includes(action.targetUserId)
        ) {
          resident.blockedUserIds.push(action.targetUserId);
        }
        const referenceId = randomId('ref');
        db.safetyActions.push({ referenceId, type: action.type, atIso: new Date().toISOString() });
        logger.info('safety_action.received', { userId, type: action.type });
        return SafetyActionResponseSchema.parse({ status: 'received', referenceId });
      });
    },
  };
}

// ---------- Auth ----------

function issueSession(db: MockDb, userId: string): AuthSession {
  const resident = requireResident(db, userId);
  const accessToken = randomId('mock_tok');
  db.sessions[accessToken] = userId;
  return AuthSessionSchema.parse({ accessToken, userId, email: resident.email });
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const mockAuthAdapter: AuthAdapter = {
  mode: 'mock',

  async startEmailSignIn(email) {
    await delay();
    if (!AuthSessionSchema.shape.email.safeParse(normalizeEmail(email)).success) {
      throw new ApiError('validation', 'Enter a valid email address.');
    }
    return { codeRequired: false };
  },

  async verifyEmailCode(email) {
    await delay();
    const normalized = normalizeEmail(email);
    if (!AuthSessionSchema.shape.email.safeParse(normalized).success) {
      throw new ApiError('validation', 'Enter a valid email address.');
    }
    return mutateDb((db) => {
      const existing = Object.entries(db.residents).find(([, r]) => r.email === normalized);
      if (existing) return issueSession(db, existing[0]);
      const userId = randomId('usr');
      db.residents[userId] = {
        email: normalized,
        tagline: '',
        isDemoPersona: false,
        blockedUserIds: [],
        profile: createEmptyProfile(userId),
      };
      logger.info('auth.sign_up', { userId });
      return issueSession(db, userId);
    });
  },

  async restoreSession(accessToken) {
    const db = await readDb();
    const userId = db.sessions[accessToken];
    const resident = userId ? db.residents[userId] : undefined;
    if (!userId || !resident) return null;
    return AuthSessionSchema.parse({ accessToken, userId, email: resident.email });
  },

  async signOut(session) {
    await mutateDb((db) => {
      delete db.sessions[session.accessToken];
    });
  },

  async listDemoAccounts(): Promise<DemoAccount[]> {
    const db = await readDb();
    return Object.values(db.residents)
      .filter((r) => r.isDemoPersona)
      .map((r) => ({ userId: r.profile.id, firstName: r.profile.firstName, tagline: r.tagline }));
  },

  async signInAsDemo(userId) {
    await delay();
    return mutateDb((db) => {
      if (!db.residents[userId]?.isDemoPersona) throw new ApiError('not_found');
      return issueSession(db, userId);
    });
  },
};

// ---------- QA switches ----------

export const mockDevTools: MockDevTools = {
  async getSettings() {
    const db = await readDb();
    return { ...db.dev };
  },
  async setForceEmptyNearby(value) {
    await mutateDb((db) => {
      db.dev.forceEmptyNearby = value;
    });
  },
  async setSimulateError(value) {
    await mutateDb((db) => {
      db.dev.simulateError = value;
    });
  },
  resetDemoData: resetDb,
};

/** Test helper: forget in-memory state so the next call reads persisted storage (simulates reload). */
export const __simulateReload = clearMemoryCache;
