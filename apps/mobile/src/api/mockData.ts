// Made-up demo residents only. Venues are real public places; no coordinates are stored.
import type {
  InterestTag,
  MeetupStatus,
  PublicVenueSummary,
  RsvpStatus,
  UserProfile,
} from '@/api/contracts';
import {
  addDaysToDateKey,
  nextWeekdayDateKey,
  pilotDateKey,
  pilotLocalToUtcIso,
} from '@/utils/dates';

/** Private backend-side record. Never returned directly; the mock client projects public shapes. */
export interface MockResident {
  email: string;
  /** Short persona description for the demo sign-in switcher only. */
  tagline: string;
  isDemoPersona: boolean;
  profile: UserProfile;
  blockedUserIds: string[];
}

export interface MockGroup {
  id: string;
  name: string;
  memberIds: string[];
  hasUnreadMessages: boolean;
}

export interface MockMeetup {
  id: string;
  groupId: string;
  title: string;
  activitySummary: string;
  icebreakers: string[];
  venueId: string;
  startsAtIso: string;
  endsAtIso: string;
  status: MeetupStatus;
  isFollowUpOffer: boolean;
  rsvps: Record<string, RsvpStatus>;
}

export interface MockDevSettings {
  forceEmptyNearby: boolean;
  simulateError: boolean;
}

export interface MockDb {
  version: 1;
  seededAtIso: string;
  residents: Record<string, MockResident>;
  venues: PublicVenueSummary[];
  groups: MockGroup[];
  meetups: MockMeetup[];
  sessions: Record<string, string>;
  safetyActions: { referenceId: string; type: string; atIso: string }[];
  dev: MockDevSettings;
}

/** A proposed meetup becomes confirmed once this many members accept. */
export const MIN_CONFIRMED_ATTENDEES = 3;

export const DEMO_EMAIL_DOMAIN = 'demo.boroughbuddy.test';

export const VENUES: PublicVenueSummary[] = [
  {
    id: 'ven_tompkins_square_park',
    name: 'Tompkins Square Park',
    type: 'park',
    neighborhoodLabel: 'Tompkins Square',
    approxWalkMinutes: 6,
    isIndoor: false,
    accessibilityNote: 'Paved paths throughout the park',
  },
  {
    id: 'ven_stuyvesant_square_park',
    name: 'Stuyvesant Square Park',
    type: 'park',
    neighborhoodLabel: 'Stuyvesant Square (just west of the East Village)',
    approxWalkMinutes: 14,
    isIndoor: false,
  },
  {
    id: 'ven_astor_place_plaza',
    name: 'Astor Place Plaza',
    type: 'plaza',
    neighborhoodLabel: 'Astor Place',
    approxWalkMinutes: 8,
    isIndoor: false,
  },
  {
    id: 'ven_cooper_triangle',
    name: 'Cooper Triangle',
    type: 'plaza',
    neighborhoodLabel: 'Cooper Square',
    approxWalkMinutes: 9,
    isIndoor: false,
  },
  {
    id: 'ven_51_astor_place',
    name: '51 Astor Place Plaza',
    type: 'pops',
    neighborhoodLabel: 'Astor Place',
    approxWalkMinutes: 8,
    isIndoor: false,
  },
  {
    id: 'ven_6bc_botanical_garden',
    name: '6BC Botanical Garden',
    type: 'community_garden',
    neighborhoodLabel: 'Alphabet City',
    approxWalkMinutes: 10,
    isIndoor: false,
    accessibilityNote: 'Open to the public during posted garden hours',
  },
  {
    id: 'ven_la_plaza_cultural',
    name: 'La Plaza Cultural',
    type: 'community_garden',
    neighborhoodLabel: 'Alphabet City',
    approxWalkMinutes: 11,
    isIndoor: false,
    accessibilityNote: 'Open to the public during posted garden hours',
  },
  {
    id: 'ven_tompkins_square_library',
    name: 'NYPL Tompkins Square Library',
    type: 'library',
    neighborhoodLabel: 'Tompkins Square',
    approxWalkMinutes: 5,
    isIndoor: true,
  },
];

interface PersonaSeed {
  key: string;
  firstName: string;
  tagline: string;
  area: UserProfile['area'];
  interests: InterestTag[];
  availability: UserProfile['availability'];
  preferredGroupSize: UserProfile['preferredGroupSize'];
  maxWalkMinutes: UserProfile['maxWalkMinutes'];
  indoorOutdoor: UserProfile['indoorOutdoor'];
}

const PERSONAS: PersonaSeed[] = [
  {
    key: 'maya',
    firstName: 'Maya',
    tagline: 'Early riser · coffee walks & photography',
    area: 'alphabet_city',
    interests: ['coffee_walks', 'photography', 'parks_gardens', 'books_reading'],
    availability: [
      { day: 'sat', block: 'morning' },
      { day: 'sun', block: 'morning' },
      { day: 'wed', block: 'evening' },
      { day: 'sat', block: 'afternoon' },
    ],
    preferredGroupSize: 5,
    maxWalkMinutes: 15,
    indoorOutdoor: 'outdoor',
  },
  {
    key: 'devon',
    firstName: 'Devon',
    tagline: 'Runner · live music fan',
    area: 'tompkins_square',
    interests: ['coffee_walks', 'running_walking', 'live_music'],
    availability: [
      { day: 'sat', block: 'morning' },
      { day: 'sun', block: 'morning' },
      { day: 'thu', block: 'evening' },
    ],
    preferredGroupSize: 6,
    maxWalkMinutes: 10,
    indoorOutdoor: 'either',
  },
  {
    key: 'priya',
    firstName: 'Priya',
    tagline: 'Bookworm · gallery hopper',
    area: 'st_marks',
    interests: ['books_reading', 'coffee_walks', 'art_museums'],
    availability: [
      { day: 'sun', block: 'morning' },
      { day: 'sat', block: 'afternoon' },
      { day: 'tue', block: 'evening' },
    ],
    preferredGroupSize: 4,
    maxWalkMinutes: 10,
    indoorOutdoor: 'either',
  },
  {
    key: 'lucas',
    firstName: 'Lucas',
    tagline: 'Board games · trivia nights',
    area: 'astor_place',
    interests: ['board_games', 'photography', 'trivia_puzzles', 'parks_gardens'],
    availability: [
      { day: 'sun', block: 'morning' },
      { day: 'fri', block: 'evening' },
      { day: 'sat', block: 'afternoon' },
    ],
    preferredGroupSize: 5,
    maxWalkMinutes: 15,
    indoorOutdoor: 'indoor',
  },
  {
    key: 'hannah',
    firstName: 'Hannah',
    tagline: 'Gardener · home cook',
    area: 'east_village_north',
    interests: ['photography', 'parks_gardens', 'food_cooking', 'coffee_walks'],
    availability: [
      { day: 'sun', block: 'morning' },
      { day: 'wed', block: 'evening' },
      { day: 'sat', block: 'afternoon' },
    ],
    preferredGroupSize: 5,
    maxWalkMinutes: 20,
    indoorOutdoor: 'outdoor',
  },
  {
    key: 'kenji',
    firstName: 'Kenji',
    tagline: 'Film photographer · indie movies',
    area: 'cooper_square',
    interests: ['photography', 'board_games', 'film_cinema', 'live_music'],
    availability: [
      { day: 'wed', block: 'evening' },
      { day: 'fri', block: 'evening' },
      { day: 'sat', block: 'afternoon' },
    ],
    preferredGroupSize: 4,
    maxWalkMinutes: 15,
    indoorOutdoor: 'either',
  },
];

export const userIdFor = (key: string) => `usr_${key}`;

export const DEMO_USER_IDS = PERSONAS.map((p) => userIdFor(p.key));

function buildResident(p: PersonaSeed): MockResident {
  return {
    email: `${p.key}@${DEMO_EMAIL_DOMAIN}`,
    tagline: p.tagline,
    isDemoPersona: true,
    blockedUserIds: [],
    profile: {
      id: userIdFor(p.key),
      firstName: p.firstName,
      ageEligible22To35: true,
      area: p.area,
      interests: p.interests,
      availability: p.availability,
      preferredGroupSize: p.preferredGroupSize,
      maxWalkMinutes: p.maxWalkMinutes,
      indoorOutdoor: p.indoorOutdoor,
      meetupInviteConsent: true,
      notificationsEnabled: true,
      onboardingCompleted: true,
    },
  };
}

export function createEmptyProfile(id: string): UserProfile {
  return {
    id,
    firstName: '',
    ageEligible22To35: false,
    area: null,
    interests: [],
    availability: [],
    preferredGroupSize: 5,
    maxWalkMinutes: 10,
    indoorOutdoor: 'either',
    meetupInviteConsent: false,
    notificationsEnabled: true,
    onboardingCompleted: false,
  };
}

const maya = userIdFor('maya');
const devon = userIdFor('devon');
const priya = userIdFor('priya');
const lucas = userIdFor('lucas');
const hannah = userIdFor('hannah');
const kenji = userIdFor('kenji');

export const GROUP_IDS = {
  tompkinsMornings: 'grp_tompkins_mornings',
  alphabetPhoto: 'grp_alphabet_photo',
} as const;

export const MEETUP_IDS = {
  firstBookSwap: 'mtg_first_book_swap',
  coffeeWalk: 'mtg_coffee_walk',
  photoWalk: 'mtg_photo_walk',
  gardenFollowUp: 'mtg_garden_follow_up',
} as const;

const SATURDAY = 6;
const SUNDAY = 0;

/**
 * Builds a fresh demo database with meetup dates relative to `now` in New York time.
 * Meetups land on weekdays every group member is free (Tompkins crew: Sunday mornings;
 * photo walkers: Saturday afternoons) so titles that name the day stay true.
 */
export function createSeedDb(now: Date = new Date()): MockDb {
  const today = pilotDateKey(now);
  const at = (dateKey: string, time: string) => pilotLocalToUtcIso(dateKey, time);
  const photoWalkDay = nextWeekdayDateKey(today, SATURDAY, 1);
  const coffeeWalkDay = nextWeekdayDateKey(today, SUNDAY, 2);
  const followUpDay = addDaysToDateKey(coffeeWalkDay, 7);
  const bookSwapDay = addDaysToDateKey(coffeeWalkDay, -14);

  const residents: Record<string, MockResident> = {};
  for (const persona of PERSONAS) {
    residents[userIdFor(persona.key)] = buildResident(persona);
  }

  return {
    version: 1,
    seededAtIso: now.toISOString(),
    residents,
    venues: VENUES,
    groups: [
      {
        id: GROUP_IDS.tompkinsMornings,
        name: 'Tompkins Morning Crew',
        memberIds: [maya, devon, priya, lucas, hannah],
        hasUnreadMessages: true,
      },
      {
        id: GROUP_IDS.alphabetPhoto,
        name: 'Alphabet City Photo Walkers',
        memberIds: [maya, kenji, hannah, lucas],
        hasUnreadMessages: false,
      },
    ],
    meetups: [
      {
        id: MEETUP_IDS.firstBookSwap,
        groupId: GROUP_IDS.tompkinsMornings,
        title: 'Sunday morning book swap',
        activitySummary: 'Bring a book you loved and leave with a new one.',
        icebreakers: ['What book do you recommend to everyone?'],
        venueId: 'ven_tompkins_square_library',
        startsAtIso: at(bookSwapDay, '11:00'),
        endsAtIso: at(bookSwapDay, '12:00'),
        status: 'completed',
        isFollowUpOffer: false,
        rsvps: {
          [maya]: 'accepted',
          [devon]: 'accepted',
          [priya]: 'accepted',
          [hannah]: 'accepted',
          [lucas]: 'declined',
        },
      },
      {
        id: MEETUP_IDS.coffeeWalk,
        groupId: GROUP_IDS.tompkinsMornings,
        title: 'Sunday morning coffee walk',
        activitySummary: 'Grab a coffee on your way and take a slow loop around the park together.',
        icebreakers: [
          'What was the first spot you found when you moved to the East Village?',
          'Best coffee within a five-minute walk?',
          'What’s one thing you want to try in the neighborhood this season?',
        ],
        venueId: 'ven_tompkins_square_park',
        startsAtIso: at(coffeeWalkDay, '10:00'),
        endsAtIso: at(coffeeWalkDay, '11:30'),
        status: 'proposed',
        isFollowUpOffer: false,
        rsvps: {
          [devon]: 'accepted',
          [priya]: 'accepted',
          [maya]: 'pending',
          [lucas]: 'pending',
          [hannah]: 'pending',
        },
      },
      {
        id: MEETUP_IDS.photoWalk,
        groupId: GROUP_IDS.alphabetPhoto,
        title: 'Saturday afternoon photo walk',
        activitySummary:
          'Phones or cameras welcome. We’ll wander the garden and swap our favorite shots.',
        icebreakers: [
          'What’s the best photo you’ve taken in the city?',
          'Film, phone or digital — and why?',
        ],
        venueId: 'ven_la_plaza_cultural',
        startsAtIso: at(photoWalkDay, '14:00'),
        endsAtIso: at(photoWalkDay, '15:30'),
        status: 'confirmed',
        isFollowUpOffer: false,
        rsvps: {
          [maya]: 'accepted',
          [kenji]: 'accepted',
          [hannah]: 'accepted',
          [lucas]: 'pending',
        },
      },
      {
        id: MEETUP_IDS.gardenFollowUp,
        groupId: GROUP_IDS.tompkinsMornings,
        title: 'Round two: Sunday morning in the garden',
        activitySummary:
          'Your group clicked at the book swap. Want to meet again among the plants?',
        icebreakers: ['What’s something new you read since the book swap?'],
        venueId: 'ven_6bc_botanical_garden',
        startsAtIso: at(followUpDay, '11:00'),
        endsAtIso: at(followUpDay, '12:30'),
        status: 'proposed',
        isFollowUpOffer: true,
        rsvps: {},
      },
    ],
    sessions: {},
    safetyActions: [],
    dev: { forceEmptyNearby: false, simulateError: false },
  };
}
