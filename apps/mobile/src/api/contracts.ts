// TEMPORARY: hoist to packages/contracts once shared workspace exists.
// These Zod schemas are the mobile app's proposal for the shared API contract (Members 2–6).
import { z } from 'zod';

export const PILOT_TIMEZONE = 'America/New_York' as const;

const Id = z.string().min(1);
const IsoDateTime = z.iso.datetime({ offset: true });

// ---------- Enums & primitives ----------

export const NeighborhoodAreaSchema = z.enum([
  'alphabet_city',
  'tompkins_square',
  'st_marks',
  'astor_place',
  'cooper_square',
  'east_village_north',
]);
export type NeighborhoodArea = z.infer<typeof NeighborhoodAreaSchema>;

export const InterestTagSchema = z.enum([
  'coffee_walks',
  'books_reading',
  'running_walking',
  'board_games',
  'photography',
  'live_music',
  'art_museums',
  'food_cooking',
  'parks_gardens',
  'trivia_puzzles',
  'film_cinema',
  'crafts_diy',
]);
export type InterestTag = z.infer<typeof InterestTagSchema>;

export const DaySchema = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export type Day = z.infer<typeof DaySchema>;

export const TimeBlockSchema = z.enum(['morning', 'afternoon', 'evening']);
export type TimeBlock = z.infer<typeof TimeBlockSchema>;

export const AvailabilitySlotSchema = z.object({
  day: DaySchema,
  block: TimeBlockSchema,
});
export type AvailabilitySlot = z.infer<typeof AvailabilitySlotSchema>;

export const VenueTypeSchema = z.enum([
  'park',
  'plaza',
  'pops',
  'community_garden',
  'library',
  'public_space',
]);
export type VenueType = z.infer<typeof VenueTypeSchema>;

export const IndoorOutdoorPrefSchema = z.enum(['indoor', 'outdoor', 'either']);
export type IndoorOutdoorPref = z.infer<typeof IndoorOutdoorPrefSchema>;

export const RsvpStatusSchema = z.enum(['pending', 'accepted', 'declined']);
export type RsvpStatus = z.infer<typeof RsvpStatusSchema>;

export const RsvpDecisionSchema = z.enum(['accepted', 'declined']);
export type RsvpDecision = z.infer<typeof RsvpDecisionSchema>;

export const MeetupStatusSchema = z.enum(['proposed', 'confirmed', 'completed', 'cancelled']);
export type MeetupStatus = z.infer<typeof MeetupStatusSchema>;

export const GroupSizeSchema = z.union([z.literal(4), z.literal(5), z.literal(6)]);
export type GroupSize = z.infer<typeof GroupSizeSchema>;

export const WalkMinutesSchema = z.union([
  z.literal(5),
  z.literal(10),
  z.literal(15),
  z.literal(20),
]);
export type WalkMinutes = z.infer<typeof WalkMinutesSchema>;

// ---------- Entities ----------

export const AuthSessionSchema = z.object({
  accessToken: z.string().min(1),
  userId: Id,
  email: z.email(),
});
export type AuthSession = z.infer<typeof AuthSessionSchema>;

const UserProfileFields = z.object({
  id: Id,
  firstName: z.string().trim().max(40),
  ageEligible22To35: z.boolean(),
  /** Null until onboarding picks a rough area. Never a street address or coordinates. */
  area: NeighborhoodAreaSchema.nullable(),
  interests: z.array(InterestTagSchema).max(12),
  availability: z.array(AvailabilitySlotSchema).max(21),
  preferredGroupSize: GroupSizeSchema,
  maxWalkMinutes: WalkMinutesSchema,
  indoorOutdoor: IndoorOutdoorPrefSchema,
  meetupInviteConsent: z.boolean(),
  notificationsEnabled: z.boolean(),
  onboardingCompleted: z.boolean(),
});

export const MIN_INTERESTS = 2;

/**
 * Self-only: never returned for other users.
 * `meetupInviteConsent` may be turned off after onboarding (invitations paused), but the backend
 * must reject the update that first sets `onboardingCompleted: true` unless consent is true.
 */
export const UserProfileSchema = UserProfileFields.superRefine((profile, ctx) => {
  if (!profile.onboardingCompleted) return;
  const missing: string[] = [];
  if (profile.firstName.length === 0) missing.push('firstName');
  if (!profile.ageEligible22To35) missing.push('ageEligible22To35');
  if (profile.area === null) missing.push('area');
  if (profile.interests.length < MIN_INTERESTS) missing.push('interests');
  if (profile.availability.length === 0) missing.push('availability');
  for (const field of missing) {
    ctx.addIssue({
      code: 'custom',
      path: [field],
      message: `${field} is required once onboarding is completed`,
    });
  }
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const UpdateProfileInputSchema = UserProfileFields.omit({ id: true }).partial();
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;

/** What other group members see. Zero PII: no area, coordinates, age, availability or feedback. */
export const PublicMemberSummarySchema = z.strictObject({
  id: Id,
  firstName: z.string().min(1).max(40),
  sharedInterests: z.array(InterestTagSchema),
});
export type PublicMemberSummary = z.infer<typeof PublicMemberSummarySchema>;

export const PublicVenueSummarySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  type: VenueTypeSchema,
  neighborhoodLabel: z.string().min(1),
  approxWalkMinutes: z.number().int().positive().max(60),
  isIndoor: z.boolean(),
  accessibilityNote: z.string().optional(),
});
export type PublicVenueSummary = z.infer<typeof PublicVenueSummarySchema>;

export const MeetupProposalSchema = z
  .strictObject({
    id: Id,
    groupId: Id,
    title: z.string().min(1),
    activitySummary: z.string().min(1),
    icebreakers: z.array(z.string().min(1)).max(5),
    venue: PublicVenueSummarySchema,
    startsAtIso: IsoDateTime,
    endsAtIso: IsoDateTime,
    timezone: z.literal(PILOT_TIMEZONE),
    confirmedCount: z.number().int().nonnegative(),
    groupSizeTarget: z.number().int().min(4).max(6),
    userRsvpStatus: RsvpStatusSchema,
    status: MeetupStatusSchema,
    isFollowUpOffer: z.boolean(),
  })
  .refine((m) => Date.parse(m.endsAtIso) > Date.parse(m.startsAtIso), {
    message: 'endsAtIso must be after startsAtIso',
    path: ['endsAtIso'],
  })
  .refine((m) => m.confirmedCount <= m.groupSizeTarget, {
    message: 'confirmedCount cannot exceed groupSizeTarget',
    path: ['confirmedCount'],
  });
export type MeetupProposal = z.infer<typeof MeetupProposalSchema>;

export const GroupSummarySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  members: z.array(PublicMemberSummarySchema).min(4).max(6),
  sharedInterests: z.array(InterestTagSchema),
  meetupsCompletedCount: z.number().int().nonnegative(),
  nextMeetupId: Id.optional(),
  hasUnreadMessages: z.boolean(),
});
export type GroupSummary = z.infer<typeof GroupSummarySchema>;

export const MatchPoolStatusSchema = z.enum(['ready', 'not_enough_nearby']);
export type MatchPoolStatus = z.infer<typeof MatchPoolStatusSchema>;

export const HomeFeedResponseSchema = z.strictObject({
  matchPoolStatus: MatchPoolStatusSchema,
  pendingInvitations: z.array(MeetupProposalSchema),
  upcomingMeetups: z.array(MeetupProposalSchema),
  followUpSuggestions: z.array(MeetupProposalSchema),
});
export type HomeFeedResponse = z.infer<typeof HomeFeedResponseSchema>;

export const ReportCategorySchema = z.enum([
  'safety_concern',
  'harassment',
  'no_show',
  'venue_problem',
  'app_bug',
  'other',
]);
export type ReportCategory = z.infer<typeof ReportCategorySchema>;

export const SafetyActionRequestSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('block_user'),
    targetUserId: Id,
  }),
  z.object({
    type: z.literal('report_issue'),
    category: ReportCategorySchema,
    details: z.string().trim().min(1).max(1000),
    meetupId: Id.optional(),
    targetUserId: Id.optional(),
  }),
  z.object({
    type: z.literal('request_account_deletion'),
    confirm: z.literal(true),
  }),
]);
export type SafetyActionRequest = z.infer<typeof SafetyActionRequestSchema>;

export const SafetyActionResponseSchema = z.object({
  status: z.literal('received'),
  referenceId: Id,
});
export type SafetyActionResponse = z.infer<typeof SafetyActionResponseSchema>;

// ---------- Display labels (UI only) ----------

export const neighborhoodAreaLabels: Record<NeighborhoodArea, string> = {
  alphabet_city: 'Alphabet City',
  tompkins_square: 'Around Tompkins Square',
  st_marks: 'St. Marks Place',
  astor_place: 'Astor Place',
  cooper_square: 'Cooper Square',
  east_village_north: 'North East Village (11th–14th St)',
};

export const interestLabels: Record<InterestTag, string> = {
  coffee_walks: 'Coffee walks',
  books_reading: 'Books & reading',
  running_walking: 'Running & walking',
  board_games: 'Board games',
  photography: 'Photography',
  live_music: 'Live music',
  art_museums: 'Art & museums',
  food_cooking: 'Food & cooking',
  parks_gardens: 'Parks & gardens',
  trivia_puzzles: 'Trivia & puzzles',
  film_cinema: 'Film',
  crafts_diy: 'Crafts & DIY',
};

export const dayLabels: Record<Day, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export const timeBlockLabels: Record<TimeBlock, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export const indoorOutdoorLabels: Record<IndoorOutdoorPref, string> = {
  indoor: 'Indoors',
  outdoor: 'Outdoors',
  either: 'Either works',
};

export const reportCategoryLabels: Record<ReportCategory, string> = {
  safety_concern: 'Safety concern',
  harassment: 'Harassment',
  no_show: 'Someone didn’t show up',
  venue_problem: 'Problem with a venue',
  app_bug: 'Something in the app is broken',
  other: 'Something else',
};

export const venueTypeLabels: Record<VenueType, string> = {
  park: 'Park',
  plaza: 'Plaza',
  pops: 'Public Space',
  community_garden: 'Community Garden',
  library: 'Library',
  public_space: 'Public Space',
};
