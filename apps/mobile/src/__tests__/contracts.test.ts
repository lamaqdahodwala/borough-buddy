import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatInTimeZone } from 'date-fns-tz';

import {
  PILOT_TIMEZONE,
  MeetupProposalSchema,
  PublicMemberSummarySchema,
  SafetyActionRequestSchema,
  UpdateProfileInputSchema,
  UserProfileSchema,
} from '@/api/contracts';
import { createMockApi, mockAuthAdapter, __simulateReload } from '@/api/mockClient';
import { createEmptyProfile, createSeedDb, DEMO_USER_IDS, VENUES } from '@/api/mockData';

const PRIVATE_KEYS = [
  'area',
  'availability',
  'email',
  'ageEligible22To35',
  'blockedUserIds',
  'rsvps',
  'lat',
  'lng',
  'latitude',
  'longitude',
  'coordinates',
  'address',
  'feedback',
];

function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => collectKeys(v, keys));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  __simulateReload();
});

describe('seed data', () => {
  const db = createSeedDb(new Date('2026-12-05T19:00:00Z'));

  it('has six onboarded demo residents with valid profiles', () => {
    expect(DEMO_USER_IDS).toHaveLength(6);
    for (const id of DEMO_USER_IDS) {
      const profile = db.residents[id]?.profile;
      expect(UserProfileSchema.safeParse(profile).success).toBe(true);
      expect(profile?.onboardingCompleted).toBe(true);
    }
  });

  it('only groups 4–6 members and covers every demo resident', () => {
    for (const group of db.groups) {
      expect(group.memberIds.length).toBeGreaterThanOrEqual(4);
      expect(group.memberIds.length).toBeLessThanOrEqual(6);
    }
    const grouped = new Set(db.groups.flatMap((g) => g.memberIds));
    expect(DEMO_USER_IDS.every((id) => grouped.has(id))).toBe(true);
  });

  it('includes every required venue type and no coordinates', () => {
    const types = new Set(VENUES.map((v) => v.type));
    for (const type of ['park', 'plaza', 'pops', 'community_garden', 'library'] as const) {
      expect(types.has(type)).toBe(true);
    }
    const keys = collectKeys(VENUES);
    expect(PRIVATE_KEYS.filter((k) => keys.has(k))).toEqual([]);
  });

  it('places upcoming meetups in the future and the completed one in the past', () => {
    const now = Date.parse('2026-12-05T19:00:00Z');
    for (const meetup of db.meetups) {
      const starts = Date.parse(meetup.startsAtIso);
      if (meetup.status === 'completed') expect(starts).toBeLessThan(now);
      else expect(starts).toBeGreaterThan(now);
    }
  });

  // One seed per day of the week (Sun Dec 6 … Sat Dec 12), late evening New York time.
  const seedDays = Array.from({ length: 7 }, (_, i) =>
    createSeedDb(new Date(`2026-12-${String(7 + i).padStart(2, '0')}T03:30:00Z`)),
  );

  it('names the real New York weekday in every meetup title, whatever day it is seeded', () => {
    for (const seeded of seedDays) {
      for (const meetup of seeded.meetups) {
        const weekday = formatInTimeZone(meetup.startsAtIso, PILOT_TIMEZONE, 'EEEE');
        const named = meetup.title.match(
          /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/,
        );
        expect(named?.[0]).toBe(weekday);
      }
    }
  });

  it('schedules meetups in a time block every group member is free', () => {
    const blockOf = (hour: number) => (hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening');
    for (const seeded of seedDays) {
      for (const meetup of seeded.meetups) {
        const day = formatInTimeZone(meetup.startsAtIso, PILOT_TIMEZONE, 'EEE').toLowerCase();
        const block = blockOf(Number(formatInTimeZone(meetup.startsAtIso, PILOT_TIMEZONE, 'H')));
        const group = seeded.groups.find((g) => g.id === meetup.groupId)!;
        for (const memberId of group.memberIds) {
          const availability = seeded.residents[memberId]!.profile.availability;
          expect(availability).toContainEqual({ day, block });
        }
      }
    }
  });
});

describe('contract rules', () => {
  it('rejects a completed onboarding profile with missing answers', () => {
    const profile = { ...createEmptyProfile('usr_x'), onboardingCompleted: true, firstName: 'Ana' };
    const result = UserProfileSchema.safeParse(profile);
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => i.path[0]);
    expect(paths).toEqual(
      expect.arrayContaining(['ageEligible22To35', 'area', 'interests', 'availability']),
    );
  });

  it('lets a completed profile pause invitations', () => {
    const db = createSeedDb(new Date('2026-12-05T19:00:00Z'));
    const profile = db.residents[DEMO_USER_IDS[0]!]!.profile;
    expect(UserProfileSchema.safeParse({ ...profile, meetupInviteConsent: false }).success).toBe(
      true,
    );
  });

  it('accepts an empty profile before onboarding', () => {
    expect(UserProfileSchema.safeParse(createEmptyProfile('usr_x')).success).toBe(true);
  });

  it('does not let profile updates change the user id', () => {
    const parsed = UpdateProfileInputSchema.parse({ id: 'usr_other', firstName: 'Ana' });
    expect(parsed).toEqual({ firstName: 'Ana' });
  });

  it('public member summaries reject private fields', () => {
    expect(
      PublicMemberSummarySchema.safeParse({
        id: 'usr_a',
        firstName: 'Ana',
        sharedInterests: [],
        area: 'st_marks',
      }).success,
    ).toBe(false);
  });

  it('requires explicit confirmation for account deletion', () => {
    expect(SafetyActionRequestSchema.safeParse({ type: 'request_account_deletion' }).success).toBe(
      false,
    );
    expect(
      SafetyActionRequestSchema.safeParse({ type: 'request_account_deletion', confirm: true })
        .success,
    ).toBe(true);
  });

  it('rejects meetups that end before they start', () => {
    const base = {
      id: 'm',
      groupId: 'g',
      title: 't',
      activitySummary: 's',
      icebreakers: [],
      venue: VENUES[0],
      startsAtIso: '2026-12-10T15:00:00Z',
      endsAtIso: '2026-12-10T14:00:00Z',
      timezone: 'America/New_York',
      confirmedCount: 0,
      groupSizeTarget: 4,
      userRsvpStatus: 'pending',
      status: 'proposed',
      isFollowUpOffer: false,
    };
    expect(MeetupProposalSchema.safeParse(base).success).toBe(false);
  });
});

describe('privacy of mock API payloads', () => {
  it('never exposes other residents’ private data in groups or feed', async () => {
    for (const userId of DEMO_USER_IDS) {
      const session = await mockAuthAdapter.signInAsDemo!(userId);
      const api = createMockApi(session);
      const payloads = [await api.getGroups(), await api.getHomeFeed()];
      const keys = collectKeys(payloads);
      expect(PRIVATE_KEYS.filter((k) => keys.has(k))).toEqual([]);
    }
  });
});
