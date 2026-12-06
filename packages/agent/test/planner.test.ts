import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  CuratedPlace,
  Interest,
  ResidentContext,
} from "@boroughbuddy/shared";
import { planEvent } from "../src/index.ts";

const allWeekdays = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const venue: CuratedPlace = {
  id: "venue-1",
  name: "Verified community garden",
  kind: "amenity",
  distanceMeters: 300,
  neighborhood: "East Village",
  verified: true,
  publicAccess: true,
  openHours: Object.fromEntries(
    allWeekdays.map((day) => [day, { open: "09:00", close: "18:00" }]),
  ),
  permissionConfirmed: true,
  capacity: 8,
  costCents: 0,
  accessibility: [],
  restrictions: [],
};

function context(overrides: Partial<ResidentContext> = {}): ResidentContext {
  return {
    buildingId: "building-1",
    timezone: "America/New_York",
    eligibleResidentCount: 4,
    interestCounts: new Map<Interest, number>([["coffee", 4]]),
    availabilityCounts: new Map([
      [0, 4],
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 4],
      [5, 4],
      [6, 4],
    ]),
    accessibilityNeeds: new Map(),
    groupSizePreference: 4,
    facilities: [],
    amenities: [venue],
    recentCategoryCounts: new Map(),
    repeatInterests: [],
    activeEventCount: 0,
    minimumGroupSize: 4,
    maximumGroupSize: 6,
    maximumActiveEvents: 4,
    radiusMeters: 1200,
    ...overrides,
  };
}

const now = new Date("2026-12-01T17:00:00.000Z");

describe("deterministic event planning", () => {
  it("forms a four-person proposal at the minimum quorum", () => {
    const result = planEvent(context(), now);
    assert.ok(result.proposal, result.reasonCodes.join(", "));
    assert.equal(result.proposal.minParticipants, 4);
    assert.equal(result.proposal.capacity, 4);
    assert.equal(result.proposal.expectedAttendance, 4);
    assert.equal(result.proposal.costCents, 0);
    assert.deepEqual(result.reasonCodes, []);
  });

  it("rejects a cohort smaller than the configured minimum", () => {
    const result = planEvent(context({ eligibleResidentCount: 3 }), now);
    assert.equal(result.proposal, null);
    assert.deepEqual(result.reasonCodes, ["not_enough_opted_in_residents"]);
  });

  it("keeps the same proposal inputs deterministic", () => {
    const first = planEvent(context(), now);
    const second = planEvent(context(), now);
    assert.equal(first.inputHash, second.inputHash);
    assert.equal(
      first.proposal?.startsAt.toISOString(),
      second.proposal?.startsAt.toISOString(),
    );
    assert.equal(first.proposal?.place.id, second.proposal?.place.id);
  });

  it("breaks ties consistently when equal interests and venues arrive in a different order", () => {
    const other = { ...venue, id: "venue-2" };
    const first = planEvent(
      context({
        interestCounts: new Map([
          ["coffee", 4],
          ["walking", 4],
        ]),
        amenities: [other, venue],
      }),
      now,
    );
    const second = planEvent(
      context({
        interestCounts: new Map([
          ["walking", 4],
          ["coffee", 4],
        ]),
        amenities: [venue, other],
      }),
      now,
    );
    assert.ok(first.proposal);
    assert.deepEqual(first, second);
  });

  it("skips planning at the active event cap", () => {
    const result = planEvent(context({ activeEventCount: 4 }), now);
    assert.deepEqual(result.reasonCodes, ["active_event_limit"]);
  });

  it("skips closed, distant and paid venues", () => {
    const result = planEvent(
      context({
        amenities: [
          { ...venue, id: "closed", openHours: {} },
          { ...venue, id: "distant", distanceMeters: 1500 },
          { ...venue, id: "paid", costCents: 500 },
        ],
      }),
      now,
    );
    assert.equal(result.proposal, null);
    assert.deepEqual(result.reasonCodes, ["no_verified_open_public_venue"]);
  });

  it("prioritizes a mutually requested follow-up over category cooldown", () => {
    const result = planEvent(
      context({
        recentCategoryCounts: new Map([["coffee-walk", 1]]),
        repeatInterests: ["coffee"],
      }),
      now,
    );
    assert.ok(result.proposal, result.reasonCodes.join(", "));
    assert.equal(result.proposal.category, "coffee-walk");
  });

  it("rejects a verified venue that cannot accommodate the shared accessibility needs", () => {
    const result = planEvent(
      context({ accessibilityNeeds: new Map([["step-free", 4]]) }),
      now,
    );
    assert.equal(result.proposal, null);
    assert.deepEqual(result.reasonCodes, ["no_verified_open_public_venue"]);
  });
});
