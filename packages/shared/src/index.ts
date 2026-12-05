import { z } from "zod";

export const eventStatusSchema = z.enum([
  "draft",
  "published",
  "completed",
  "cancelled",
]);
export type EventStatus = z.infer<typeof eventStatusSchema>;

export const eventInviteStatusSchema = z.enum([
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  "expired",
]);
export type EventInviteStatus = z.infer<typeof eventInviteStatusSchema>;

export const rsvpStatusSchema = z.enum(["going", "waitlisted", "cancelled"]);
export type RsvpStatus = z.infer<typeof rsvpStatusSchema>;

export const socialStyleSchema = z.enum([
  "easygoing",
  "thoughtful",
  "energetic",
  "curious",
]);
export type SocialStyle = z.infer<typeof socialStyleSchema>;

export const interestSchema = z.enum([
  "coffee",
  "walking",
  "running",
  "board-games",
  "books",
  "cooking",
  "art",
  "music",
  "fitness",
  "food",
  "gardening",
  "photography",
  "movies",
  "crafts",
]);
export type Interest = z.infer<typeof interestSchema>;

export const accessibilityNeedSchema = z.enum([
  "step-free",
  "low-sensory",
  "hearing-support",
  "nearby-restroom",
]);
export type AccessibilityNeed = z.infer<typeof accessibilityNeedSchema>;

export const availabilityWindowSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
});
export type AvailabilityWindow = z.infer<typeof availabilityWindowSchema>;

export const profileInputSchema = z.object({
  firstName: z.string().trim().min(1).max(40),
  isAdult: z.literal(true),
  interests: z.array(interestSchema).min(2).max(8),
  accessibilityNeeds: z.array(accessibilityNeedSchema).max(4).default([]),
  socialStyle: socialStyleSchema,
  availability: z.array(availabilityWindowSchema).min(1).max(14),
  maxGroupSize: z.number().int().min(4).max(15).default(8),
  maxWalkMinutes: z.number().int().min(5).max(30).default(15),
  optedInToPlanning: z.boolean(),
  consentVersion: z.string().min(1).max(30),
});
export type ProfileInput = z.infer<typeof profileInputSchema>;

export const eventSummarySchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  timezone: z.string(),
  status: eventStatusSchema,
  capacity: z.number().int(),
  minParticipants: z.number().int(),
  goingCount: z.number().int(),
  myRsvp: rsvpStatusSchema.nullable(),
  myInvitation: eventInviteStatusSchema.nullable(),
  feedbackSubmitted: z.boolean(),
  venue: z.object({
    name: z.string(),
    address: z.string(),
    neighborhood: z.string(),
    kind: z.enum(["facility", "amenity"]),
    accessibility: z.array(z.string()),
  }),
});
export type EventSummary = z.infer<typeof eventSummarySchema>;

export interface EventChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
  isMine: boolean;
}

export const feedbackInputSchema = z.discriminatedUnion("attended", [
  z.object({ attended: z.literal(false) }),
  z.object({
    attended: z.literal(true),
    enjoyment: z.number().int().min(1).max(5),
    feltSafe: z.boolean(),
    wouldMeetAgain: z.boolean(),
    comment: z.string().trim().max(1000).optional(),
  }),
]);
export type FeedbackInput = z.infer<typeof feedbackInputSchema>;

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  code: z.string().optional(),
});
export type ApiProblem = z.infer<typeof problemSchema>;

export const apiEnvelopeSchema = z.object({
  data: z.unknown(),
});

export const notificationTypeSchema = z.enum([
  "published",
  "invitation",
  "recurring",
  "reminder",
  "waitlist",
  "cancellation",
  "feedback",
  "message",
]);
export type NotificationType = z.infer<typeof notificationTypeSchema>;

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  eventId: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface ResidentContext {
  buildingId: string;
  timezone: string;
  eligibleResidentCount: number;
  interestCounts: ReadonlyMap<Interest, number>;
  availabilityCounts: ReadonlyMap<number, number>;
  accessibilityNeeds: ReadonlyMap<string, number>;
  groupSizePreference: number;
  facilities: readonly CuratedPlace[];
  amenities: readonly CuratedPlace[];
  recentCategoryCounts: ReadonlyMap<string, number>;
  repeatInterests: readonly Interest[];
  activeEventCount: number;
  minimumGroupSize: number;
  maximumGroupSize: number;
  maximumActiveEvents: number;
  radiusMeters: number;
}

export interface CuratedPlace {
  id: string;
  name: string;
  kind: "facility" | "amenity";
  distanceMeters: number;
  neighborhood: string;
  verified: boolean;
  publicAccess: boolean;
  openHours: Readonly<Record<string, { open: string; close: string }>> | null;
  permissionConfirmed: boolean;
  capacity: number | null;
  costCents: number;
  accessibility: readonly string[];
  restrictions: readonly string[];
}

export interface EventProposal {
  title: string;
  description: string;
  category: string;
  activityTags: readonly Interest[];
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  minParticipants: number;
  expectedAttendance: number;
  rationale: string;
  place: CuratedPlace;
  costCents: number;
}
