import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { v7 } from "uuid";

const id = () =>
  uuid("id")
    .primaryKey()
    .$defaultFn(() => v7());
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const eventStatus = pgEnum("event_status", [
  "draft",
  "published",
  "completed",
  "cancelled",
]);
export const rsvpStatus = pgEnum("rsvp_status", [
  "going",
  "waitlisted",
  "cancelled",
]);
export const eventInviteStatus = pgEnum("event_invite_status", [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  "expired",
]);
export const verificationStatus = pgEnum("verification_status", [
  "unverified",
  "verified",
  "rejected",
]);
export const notificationType = pgEnum("notification_type", [
  "published",
  "invitation",
  "recurring",
  "reminder",
  "waitlist",
  "cancellation",
  "feedback",
  "message",
]);

export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("accounts_user_id_idx").on(table.userId)],
);

export const verifications = pgTable("verifications", {
  id: id(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const pilotAreas = pgTable("pilot_areas", {
  id: id(),
  ntaCode: text("nta_code").notNull().unique(),
  name: text("name").notNull(),
  boundaryGeoJson: jsonb("boundary_geojson").$type<Record<string, unknown>>(),
  createdAt: createdAt(),
});

export const buildings = pgTable(
  "buildings",
  {
    id: id(),
    pilotAreaId: uuid("pilot_area_id")
      .notNull()
      .references(() => pilotAreas.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    timezone: text("timezone").notNull().default("America/New_York"),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [
    index("buildings_pilot_area_id_idx").on(table.pilotAreaId),
    index("buildings_active_idx").on(table.id, table.active),
  ],
);

export const buildingSettings = pgTable("building_settings", {
  buildingId: uuid("building_id")
    .primaryKey()
    .references(() => buildings.id, { onDelete: "cascade" }),
  agentEnabled: boolean("agent_enabled").notNull().default(false),
  minGroupSize: integer("min_group_size").notNull().default(4),
  maxGroupSize: integer("max_group_size").notNull().default(12),
  maxActiveEvents: integer("max_active_events").notNull().default(4),
  radiusMeters: integer("radius_meters").notNull().default(1200),
  quietStartMinute: integer("quiet_start_minute").notNull().default(480),
  quietEndMinute: integer("quiet_end_minute").notNull().default(1320),
  createdAt: createdAt(),
});

export const facilities = pgTable(
  "facilities",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    capacity: integer("capacity"),
    openHours: jsonb("open_hours").$type<Record<string, unknown>>(),
    accessibility: text("accessibility").array().notNull().default([]),
    rules: text("rules").array().notNull().default([]),
    permissionConfirmed: boolean("permission_confirmed")
      .notNull()
      .default(false),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [index("facilities_building_id_idx").on(table.buildingId)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    active: boolean("active").notNull().default(true),
    joinedAt: createdAt(),
  },
  (table) => [
    index("memberships_building_user_idx").on(table.buildingId, table.userId),
    uniqueIndex("memberships_one_active_per_user_idx")
      .on(table.userId)
      .where(sql.raw("active = true")),
  ],
);

export const inviteCodes = pgTable(
  "invite_codes",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull().unique(),
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index("invite_codes_building_id_idx").on(table.buildingId)],
);

export const residentProfiles = pgTable(
  "resident_profiles",
  {
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    firstName: text("first_name").notNull(),
    adultConfirmedAt: timestamp("adult_confirmed_at", {
      withTimezone: true,
    }).notNull(),
    socialStyle: text("social_style").notNull(),
    maxGroupSize: integer("max_group_size").notNull().default(8),
    maxWalkMinutes: integer("max_walk_minutes").notNull().default(15),
    optedInToPlanning: boolean("opted_in_to_planning").notNull().default(false),
    consentVersion: text("consent_version").notNull(),
    householdSizeBand: text("household_size_band"),
    childAgeBands: text("child_age_bands").array().notNull().default([]),
    accessibilityNeeds: text("accessibility_needs")
      .array()
      .notNull()
      .default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.buildingId, table.userId] }),
    index("resident_profiles_building_optin_idx").on(
      table.buildingId,
      table.optedInToPlanning,
    ),
  ],
);

export const residentInterests = pgTable(
  "resident_interests",
  {
    buildingId: uuid("building_id").notNull(),
    userId: uuid("user_id").notNull(),
    interest: text("interest").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      columns: [table.buildingId, table.userId, table.interest],
    }),
    index("resident_interests_building_interest_idx").on(
      table.buildingId,
      table.interest,
    ),
  ],
);

export const availabilityWindows = pgTable(
  "availability_windows",
  {
    id: id(),
    buildingId: uuid("building_id").notNull(),
    userId: uuid("user_id").notNull(),
    weekday: integer("weekday").notNull(),
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("availability_building_weekday_idx").on(
      table.buildingId,
      table.weekday,
    ),
    check(
      "availability_window_valid",
      sql.raw(
        "weekday between 0 and 6 and start_minute >= 0 and end_minute <= 1440 and end_minute > start_minute",
      ),
    ),
  ],
);

export const amenities = pgTable(
  "amenities",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    sourceId: text("source_id"),
    name: text("name").notNull(),
    address: text("address").notNull(),
    category: text("category").notNull(),
    neighborhood: text("neighborhood").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    publicAccess: boolean("public_access").notNull().default(false),
    openHours: jsonb("open_hours").$type<Record<string, unknown>>(),
    capacity: integer("capacity"),
    costCents: integer("cost_cents").notNull().default(0),
    accessibility: text("accessibility").array().notNull().default([]),
    restrictions: text("restrictions").array().notNull().default([]),
    verificationStatus: verificationStatus("verification_status")
      .notNull()
      .default("unverified"),
    verifiedBy: text("verified_by"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("amenities_building_verified_idx").on(
      table.buildingId,
      table.verificationStatus,
    ),
    uniqueIndex("amenities_building_source_idx").on(
      table.buildingId,
      table.source,
      table.sourceId,
    ),
  ],
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    status: text("status").notNull(),
    promptVersion: text("prompt_version").notNull().default("deterministic-v1"),
    eligibleCount: integer("eligible_count").notNull().default(0),
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("agent_runs_building_started_idx").on(
      table.buildingId,
      table.startedAt,
    ),
  ],
);

export const events = pgTable(
  "events",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    agentRunId: uuid("agent_run_id").references(() => agentRuns.id, {
      onDelete: "set null",
    }),
    followUpEventId: uuid("follow_up_event_id").references(
      (): AnyPgColumn => events.id,
      { onDelete: "set null" },
    ),
    source: text("source").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    activityTags: text("activity_tags").array().notNull().default([]),
    rationale: text("rationale").notNull(),
    expectedAttendance: integer("expected_attendance").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    timezone: text("timezone").notNull(),
    status: eventStatus("status").notNull().default("draft"),
    capacity: integer("capacity").notNull(),
    minParticipants: integer("min_participants").notNull(),
    costCents: integer("cost_cents").notNull().default(0),
    facilityId: uuid("facility_id").references(() => facilities.id, {
      onDelete: "restrict",
    }),
    amenityId: uuid("amenity_id").references(() => amenities.id, {
      onDelete: "restrict",
    }),
    customPlaceLabel: text("custom_place_label"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("events_building_status_start_idx").on(
      table.buildingId,
      table.status,
      table.startsAt,
    ),
    index("events_agent_run_id_idx").on(table.agentRunId),
    check(
      "events_location_exactly_one",
      sql.raw(
        "(case when facility_id is null then 0 else 1 end + case when amenity_id is null then 0 else 1 end + case when custom_place_label is null then 0 else 1 end) = 1",
      ),
    ),
    check(
      "events_valid_capacity",
      sql.raw(
        "capacity > 0 and min_participants >= 4 and min_participants <= capacity and capacity <= 20",
      ),
    ),
    check("events_free", sql.raw("cost_cents = 0")),
    check("events_valid_times", sql.raw("ends_at > starts_at")),
    check(
      "agent_events_have_run",
      sql.raw("source <> 'agent' or agent_run_id is not null"),
    ),
  ],
);

export const eventRsvps = pgTable(
  "event_rsvps",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: rsvpStatus("status").notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("event_rsvps_event_user_idx").on(table.eventId, table.userId),
    index("event_rsvps_building_event_status_idx").on(
      table.buildingId,
      table.eventId,
      table.status,
    ),
    index("event_rsvps_waitlist_order_idx").on(
      table.buildingId,
      table.eventId,
      table.status,
      table.createdAt,
    ),
  ],
);

export const eventInvites = pgTable(
  "event_invites",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: eventInviteStatus("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("event_invites_event_user_idx").on(table.eventId, table.userId),
    index("event_invites_building_user_status_idx").on(
      table.buildingId,
      table.userId,
      table.status,
    ),
    index("event_invites_expiry_idx").on(
      table.buildingId,
      table.status,
      table.expiresAt,
    ),
  ],
);

export const eventFeedback = pgTable(
  "event_feedback",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    enjoyment: integer("enjoyment").notNull(),
    feltSafe: boolean("felt_safe").notNull(),
    wouldMeetAgain: boolean("would_meet_again").notNull(),
    comment: text("comment"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("event_feedback_event_user_idx").on(
      table.eventId,
      table.userId,
    ),
    index("event_feedback_building_event_idx").on(
      table.buildingId,
      table.eventId,
    ),
    check("event_feedback_rating_range", sql.raw("enjoyment between 1 and 5")),
  ],
);

export const eventAttendance = pgTable(
  "event_attendance",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attended: boolean("attended").notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("event_attendance_event_user_idx").on(
      table.eventId,
      table.userId,
    ),
    index("event_attendance_building_event_idx").on(
      table.buildingId,
      table.eventId,
    ),
  ],
);

export const eventMessages = pgTable(
  "event_messages",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("event_messages_event_created_idx").on(
      table.buildingId,
      table.eventId,
      table.createdAt,
    ),
  ],
);

export const residentBlocks = pgTable(
  "resident_blocks",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    blockerUserId: uuid("blocker_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedUserId: uuid("blocked_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("resident_blocks_pair_idx").on(
      table.buildingId,
      table.blockerUserId,
      table.blockedUserId,
    ),
    index("resident_blocks_target_idx").on(
      table.buildingId,
      table.blockedUserId,
      table.blockerUserId,
    ),
  ],
);

export const residentReports = pgTable(
  "resident_reports",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    reporterUserId: uuid("reporter_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetUserId: uuid("target_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    category: text("category").notNull(),
    details: text("details"),
    createdAt: createdAt(),
  },
  (table) => [
    index("resident_reports_building_created_idx").on(
      table.buildingId,
      table.createdAt,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    type: notificationType("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    readAt: timestamp("read_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    pushSkippedAt: timestamp("push_skipped_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("notifications_building_user_created_idx").on(
      table.buildingId,
      table.userId,
      table.createdAt,
    ),
  ],
);

export const pushTokens = pgTable(
  "push_tokens",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    platform: text("platform").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("push_tokens_building_user_active_idx").on(
      table.buildingId,
      table.userId,
      table.active,
    ),
  ],
);

export const agentActions = pgTable(
  "agent_actions",
  {
    id: id(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    agentRunId: uuid("agent_run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    inputHash: text("input_hash").notNull(),
    outcome: text("outcome").notNull(),
    reasonCodes: text("reason_codes").array().notNull().default([]),
    createdAt: createdAt(),
  },
  (table) => [
    index("agent_actions_building_run_idx").on(
      table.buildingId,
      table.agentRunId,
    ),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    buildingId: uuid("building_id").references(() => buildings.id, {
      onDelete: "set null",
    }),
    actorType: text("actor_type").notNull(),
    actorId: uuid("actor_id"),
    action: text("action").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: uuid("subject_id"),
    requestId: text("request_id"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: createdAt(),
  },
  (table) => [
    index("audit_log_building_created_idx").on(
      table.buildingId,
      table.createdAt,
    ),
    index("audit_log_subject_idx").on(table.subjectType, table.subjectId),
  ],
);

export type User = typeof users.$inferSelect;
export type Building = typeof buildings.$inferSelect;
export type Event = typeof events.$inferSelect;
