import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shapeEvent } from "../src/event-shape.js";

const baseRow = {
  id: "00000000-0000-7000-8000-000000000001",
  title: "Neighborhood coffee",
  description: "Meet neighbors",
  category: "coffee",
  starts_at: new Date("2027-01-08T15:00:00.000Z"),
  ends_at: new Date("2027-01-08T16:00:00.000Z"),
  timezone: "America/New_York",
  capacity: 6,
  min_participants: 4,
  going_count: 4,
  my_rsvp: null,
  my_invitation: "pending",
  feedback_submitted: false,
  venue_name: "Private Cafe Address",
  venue_address: "123 Private Street",
  neighborhood: "East Village",
  venue_kind: "amenity",
  accessibility: [],
};

describe("event venue privacy", () => {
  it("withholds venue details from draft invitations", () => {
    const event = shapeEvent({ ...baseRow, status: "draft" });
    assert.equal(event.venue.name, "Shared after confirmation");
    assert.equal(event.venue.address, "");
    assert.equal(event.venue.neighborhood, "");
    assert.ok(!JSON.stringify(event).includes("Private Cafe Address"));
    assert.ok(!JSON.stringify(event).includes("123 Private Street"));
  });

  it("shares the verified venue after the event is confirmed", () => {
    const event = shapeEvent({ ...baseRow, status: "published" });
    assert.equal(event.venue.name, "Private Cafe Address");
    assert.equal(event.venue.address, "123 Private Street");
  });
});
