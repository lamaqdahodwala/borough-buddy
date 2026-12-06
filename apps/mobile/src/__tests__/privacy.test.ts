import AsyncStorage from '@react-native-async-storage/async-storage';

import { neighborhoodAreaLabels, PublicMemberSummarySchema } from '@/api/contracts';
import { __simulateReload, createMockApi, mockAuthAdapter } from '@/api/mockClient';
import { DEMO_EMAIL_DOMAIN, DEMO_USER_IDS, MEETUP_IDS, userIdFor, VENUES } from '@/api/mockData';
import { readDb } from '@/api/mockDb';
import { sanitizeLogFields } from '@/utils/logger';

// Keys that must never appear in anything the app receives about other people or places.
const PRIVATE_KEYS = [
  'area',
  'availability',
  'email',
  'ageEligible22To35',
  'age',
  'birthDate',
  'blockedUserIds',
  'rsvps',
  'lat',
  'lng',
  'latitude',
  'longitude',
  'coordinates',
  'address',
  'feedback',
  'comments',
  'cost',
  'costCents',
  'price',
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

async function signInAs(userId: string) {
  const session = await mockAuthAdapter.signInAsDemo!(userId);
  return createMockApi(session);
}

/** Everything a signed-in user can fetch about the world outside their own profile. */
async function sharedPayloads(userId: string) {
  const api = await signInAs(userId);
  const feed = await api.getHomeFeed();
  const groups = await api.getGroups();
  const meetupIds = [
    ...feed.pendingInvitations,
    ...feed.upcomingMeetups,
    ...feed.followUpSuggestions,
  ].map((m) => m.id);
  const meetups = await Promise.all(meetupIds.map((id) => api.getMeetupById(id)));
  const venues = await Promise.all(VENUES.map((v) => api.getVenueById(v.id)));
  return { feed, groups, meetups, venues };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  __simulateReload();
});

describe('privacy of mock payloads', () => {
  it.each(DEMO_USER_IDS)('%s never receives private fields', async (userId) => {
    const keys = collectKeys(await sharedPayloads(userId));
    expect(PRIVATE_KEYS.filter((k) => keys.has(k))).toEqual([]);
  });

  it('describes group members with id, first name and shared interests only', async () => {
    const { groups } = await sharedPayloads(userIdFor('maya'));
    for (const member of groups.flatMap((g) => g.members)) {
      expect(Object.keys(member).sort()).toEqual(['firstName', 'id', 'sharedInterests']);
      expect(PublicMemberSummarySchema.safeParse(member).success).toBe(true);
    }
  });

  it('only shares interests the viewer also has', async () => {
    const api = await signInAs(userIdFor('maya'));
    const mine = new Set((await api.getMe()).interests);
    for (const member of (await api.getGroups()).flatMap((g) => g.members)) {
      expect(member.sharedInterests.every((i) => mine.has(i))).toBe(true);
    }
  });

  it('never includes other residents’ area labels or emails in serialized payloads', async () => {
    const db = await readDb();
    const viewer = userIdFor('maya');
    const text = JSON.stringify(await sharedPayloads(viewer));
    expect(text).not.toContain(DEMO_EMAIL_DOMAIN);
    // Venue labels describe public places, so compare against the residents' own area labels only
    // where they can't be confused with a venue's neighborhood label.
    for (const [id, resident] of Object.entries(db.residents)) {
      if (id === viewer || !resident.profile.area) continue;
      const label = neighborhoodAreaLabels[resident.profile.area];
      if (VENUES.some((v) => v.neighborhoodLabel === label)) continue;
      expect(text).not.toContain(label);
    }
  });

  it('getMe returns only the signed-in user’s own profile', async () => {
    const api = await signInAs(userIdFor('devon'));
    const me = await api.getMe();
    expect(me.id).toBe(userIdFor('devon'));
    expect(me.firstName).toBe('Devon');
  });

  it('keeps block lists and reports out of every other user’s payloads', async () => {
    const maya = await signInAs(userIdFor('maya'));
    const receipt = await maya.submitSafetyAction({
      type: 'block_user',
      targetUserId: userIdFor('devon'),
    });
    expect(Object.keys(receipt).sort()).toEqual(['referenceId', 'status']);
    await maya.submitSafetyAction({
      type: 'report_issue',
      category: 'no_show',
      details: 'Private details for the team only',
    });

    const devonView = JSON.stringify(await sharedPayloads(userIdFor('devon')));
    expect(devonView).not.toContain('Private details');
    expect(devonView).not.toContain(receipt.referenceId);
    expect(collectKeys(JSON.parse(devonView)).has('blockedUserIds')).toBe(false);
  });

  it('exposes no feedback for completed meetups', async () => {
    const api = await signInAs(userIdFor('maya'));
    const completed = await api.getMeetupById(MEETUP_IDS.firstBookSwap);
    expect(collectKeys(completed).has('feedback')).toBe(false);
  });

  it('redacts private fields from logs', () => {
    expect(
      sanitizeLogFields({
        userId: 'usr_maya',
        email: 'maya@example.com',
        area: 'alphabet_city',
        availability: [{ day: 'sat', block: 'morning' }],
        details: 'report text',
        blockedUserId: 'usr_devon',
      }),
    ).toEqual({
      userId: expect.stringMatching(/^u_[0-9a-f]{8}$/),
      email: '[redacted]',
      area: '[redacted]',
      availability: '[redacted]',
      details: '[redacted]',
      blockedUserId: '[redacted]',
    });
  });
});
