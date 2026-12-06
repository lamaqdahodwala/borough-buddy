import AsyncStorage from '@react-native-async-storage/async-storage';

import { __simulateReload, createMockApi, mockAuthAdapter, mockDevTools } from '@/api/mockClient';
import { GROUP_IDS, MEETUP_IDS, userIdFor } from '@/api/mockData';
import { ApiError } from '@/api/errors';

const maya = userIdFor('maya');
const priya = userIdFor('priya');

async function signInAs(userId: string) {
  const session = await mockAuthAdapter.signInAsDemo!(userId);
  return { session, api: createMockApi(session) };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  __simulateReload();
});

describe('mock auth', () => {
  it('lists the six demo residents', async () => {
    const accounts = await mockAuthAdapter.listDemoAccounts!();
    expect(accounts.map((a) => a.firstName)).toEqual([
      'Maya',
      'Devon',
      'Priya',
      'Lucas',
      'Hannah',
      'Kenji',
    ]);
  });

  it('restores a session after reload and rejects it after sign-out', async () => {
    const { session } = await signInAs(maya);
    __simulateReload();
    expect(await mockAuthAdapter.restoreSession(session.accessToken)).toEqual(session);

    await mockAuthAdapter.signOut(session);
    expect(await mockAuthAdapter.restoreSession(session.accessToken)).toBeNull();
    await expect(createMockApi(session).getMe()).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('signs up a brand-new user who sees no fabricated matches', async () => {
    expect(await mockAuthAdapter.startEmailSignIn('New.Person@Example.com')).toEqual({
      codeRequired: false,
    });
    const session = await mockAuthAdapter.verifyEmailCode('New.Person@Example.com');
    expect(session.email).toBe('new.person@example.com');

    const api = createMockApi(session);
    const me = await api.getMe();
    expect(me.onboardingCompleted).toBe(false);
    expect(await api.getHomeFeed()).toEqual({
      matchPoolStatus: 'not_enough_nearby',
      pendingInvitations: [],
      upcomingMeetups: [],
      followUpSuggestions: [],
    });
    expect(await api.getGroups()).toEqual([]);

    const again = await mockAuthAdapter.verifyEmailCode('new.person@example.com');
    expect(again.userId).toBe(session.userId);
  });

  it('rejects invalid emails', async () => {
    await expect(mockAuthAdapter.startEmailSignIn('not-an-email')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('home feed and RSVPs', () => {
  it('gives Maya a pending invitation, an upcoming meetup and a follow-up', async () => {
    const { api } = await signInAs(maya);
    const feed = await api.getHomeFeed();
    expect(feed.matchPoolStatus).toBe('ready');
    expect(feed.pendingInvitations.map((m) => m.id)).toEqual([MEETUP_IDS.coffeeWalk]);
    expect(feed.upcomingMeetups.map((m) => m.id)).toEqual([MEETUP_IDS.photoWalk]);
    expect(feed.followUpSuggestions.map((m) => m.id)).toEqual([MEETUP_IDS.gardenFollowUp]);
  });

  it('only changes RSVP on an explicit response and persists it', async () => {
    const { api } = await signInAs(maya);
    const before = await api.getMeetupById(MEETUP_IDS.coffeeWalk);
    expect(before).toMatchObject({
      userRsvpStatus: 'pending',
      status: 'proposed',
      confirmedCount: 2,
    });

    const accepted = await api.respondToMeetup(MEETUP_IDS.coffeeWalk, 'accepted');
    expect(accepted).toMatchObject({
      userRsvpStatus: 'accepted',
      status: 'confirmed',
      confirmedCount: 3,
    });

    __simulateReload();
    const feed = await api.getHomeFeed();
    expect(feed.pendingInvitations).toEqual([]);
    expect(feed.upcomingMeetups.map((m) => m.id)).toEqual([
      MEETUP_IDS.photoWalk,
      MEETUP_IDS.coffeeWalk,
    ]);

    // Other members' RSVPs are untouched.
    const { api: priyaApi } = await signInAs(priya);
    const priyaView = await priyaApi.getMeetupById(MEETUP_IDS.coffeeWalk);
    expect(priyaView.userRsvpStatus).toBe('accepted');
    expect(priyaView.confirmedCount).toBe(3);
  });

  it('removes a declined follow-up from the feed', async () => {
    const { api } = await signInAs(maya);
    await api.respondToMeetup(MEETUP_IDS.gardenFollowUp, 'declined');
    expect((await api.getHomeFeed()).followUpSuggestions).toEqual([]);
  });

  it('treats meetups from other groups as not found', async () => {
    const { api } = await signInAs(priya);
    await expect(api.getMeetupById(MEETUP_IDS.photoWalk)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(api.respondToMeetup(MEETUP_IDS.photoWalk, 'accepted')).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('refuses to RSVP to a completed meetup', async () => {
    const { api } = await signInAs(maya);
    await expect(api.respondToMeetup(MEETUP_IDS.firstBookSwap, 'accepted')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('returns group summaries with first names and shared interests only', async () => {
    const { api } = await signInAs(maya);
    const groups = await api.getGroups();
    expect(groups.map((g) => g.id)).toEqual([GROUP_IDS.tompkinsMornings, GROUP_IDS.alphabetPhoto]);
    const crew = groups[0]!;
    expect(crew.members).toHaveLength(5);
    expect(crew.meetupsCompletedCount).toBe(1);
    expect(crew.nextMeetupId).toBe(MEETUP_IDS.coffeeWalk);
  });
});

describe('profile updates', () => {
  it('validates and persists updates', async () => {
    const { api } = await signInAs(maya);
    const updated = await api.updateProfile({
      maxWalkMinutes: 20,
      interests: ['board_games', 'film_cinema'],
    });
    expect(updated.maxWalkMinutes).toBe(20);
    __simulateReload();
    expect((await api.getMe()).interests).toEqual(['board_games', 'film_cinema']);
  });

  it('rejects updates that would break a completed profile', async () => {
    const { api } = await signInAs(maya);
    await expect(api.updateProfile({ interests: ['board_games'] })).rejects.toMatchObject({
      code: 'validation',
    });
  });

  it('lets an onboarded user pause and resume invitations', async () => {
    const { api } = await signInAs(maya);
    expect((await api.updateProfile({ meetupInviteConsent: false })).meetupInviteConsent).toBe(
      false,
    );
    expect((await api.getHomeFeed()).matchPoolStatus).toBe('not_enough_nearby');
    await api.updateProfile({ meetupInviteConsent: true });
    expect((await api.getHomeFeed()).matchPoolStatus).toBe('ready');
  });

  it('refuses to finish onboarding without invite consent', async () => {
    const session = await mockAuthAdapter.verifyEmailCode('new.person@example.com');
    const api = createMockApi(session);
    const answers = {
      firstName: 'Ana',
      ageEligible22To35: true,
      area: 'st_marks' as const,
      interests: ['board_games' as const, 'photography' as const],
      availability: [{ day: 'sat' as const, block: 'morning' as const }],
    };
    await api.updateProfile(answers);
    await expect(
      api.updateProfile({ onboardingCompleted: true, meetupInviteConsent: false }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(
      (await api.updateProfile({ onboardingCompleted: true, meetupInviteConsent: true }))
        .onboardingCompleted,
    ).toBe(true);
  });
});

describe('dev tools', () => {
  it('previews the empty neighborhood state', async () => {
    const { api } = await signInAs(maya);
    await mockDevTools.setForceEmptyNearby(true);
    expect((await api.getHomeFeed()).matchPoolStatus).toBe('not_enough_nearby');
    await mockDevTools.setForceEmptyNearby(false);
    expect((await api.getHomeFeed()).matchPoolStatus).toBe('ready');
  });

  it('simulates server errors', async () => {
    const { api } = await signInAs(maya);
    await mockDevTools.setSimulateError(true);
    await expect(api.getHomeFeed()).rejects.toMatchObject({ code: 'server' });
  });

  it('resets demo data but keeps demo residents signed in', async () => {
    const { api, session } = await signInAs(maya);
    await api.respondToMeetup(MEETUP_IDS.coffeeWalk, 'accepted');
    await mockDevTools.resetDemoData();
    expect(await mockAuthAdapter.restoreSession(session.accessToken)).toEqual(session);
    expect((await api.getMeetupById(MEETUP_IDS.coffeeWalk)).userRsvpStatus).toBe('pending');
  });
});
