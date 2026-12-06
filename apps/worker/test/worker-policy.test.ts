import assert from "node:assert/strict";
import test from "node:test";
import type { PoolClient } from "pg";
import { parsePlanningContext, weekKey } from "../src/planning-context.js";
import { deliverPendingPushes } from "../src/push-delivery.js";

const buildingId = "01963700-8c6e-7000-8000-aaa000000001";
const context = {
  buildingId,
  timezone: "America/New_York",
  eligibleResidentCount: 5,
  interestCounts: { coffee: 5 },
  availabilityCounts: { 0: 5 },
  accessibilityCounts: {},
  groupSizePreference: 6,
  verifiedPlaces: [],
  recentCategoryCounts: {},
  repeatInterests: [],
  activeEventCount: 1,
  minimumGroupSize: 4,
  maximumGroupSize: 6,
  maximumActiveEvents: 4,
  radiusMeters: 1000,
};

test("week keys use the building date through DST and the ISO year boundary", () => {
  const ny = "America/New_York";
  assert.equal(weekKey(new Date("2026-03-09T01:00:00Z"), ny), "2026-W10");
  assert.equal(weekKey(new Date("2026-03-09T04:00:00Z"), ny), "2026-W11");
  assert.equal(weekKey(new Date("2027-01-01T04:59:59Z"), ny), "2026-W53");
  assert.equal(weekKey(new Date("2027-01-04T05:00:00Z"), ny), "2027-W01");
});

test("planner receives only valid scoped aggregates", () => {
  const result = parsePlanningContext(
    { ...context, email: "test@example.test" },
    buildingId,
  );
  assert.ok(result);
  assert.equal("email" in result, false);
  assert.deepEqual([...result.interestCounts], [["coffee", 5]]);
  assert.equal(parsePlanningContext(context, "different"), null);
  assert.equal(
    parsePlanningContext(
      { ...context, interestCounts: { coffee: 2 } },
      buildingId,
    ),
    null,
  );
  assert.equal(
    parsePlanningContext({ ...context, timezone: "invalid" }, buildingId),
    null,
  );
});

test("quiet hours, quotas, failures and accepted pushes update the right state", async () => {
  const notices = [
    { id: "cancel", user_id: "1", type: "cancellation" },
    { id: "quota", user_id: "2", type: "invitation" },
    { id: "no-token", user_id: "3", type: "invitation" },
    { id: "offline", user_id: "4", type: "invitation" },
    { id: "delivered", user_id: "5", type: "invitation" },
    { id: "invalid", user_id: "6", type: "reminder" },
  ];
  const sent: string[] = [];
  const skipped: string[] = [];
  const pruned: string[] = [];
  const requests: string[] = [];
  const client = {
    async query(sql: string, params: [string, string | boolean]) {
      if (sql.startsWith("select id, user_id")) {
        return { rows: params[1] ? notices.slice(0, 1) : notices.slice(1) };
      }
      if (sql.startsWith("select count")) {
        return { rows: [{ count: params[1] === "2" ? 3 : 0 }] };
      }
      if (sql.startsWith("select token")) {
        return {
          rows: params[1] === "3" ? [] : [{ token: params[1] }],
          rowCount: params[1] === "3" ? 0 : 1,
        };
      }
      if (sql.startsWith("update push_tokens")) pruned.push(String(params[1]));
      else if (sql.includes("set push_skipped_at")) skipped.push(params[0]);
      else if (sql.includes("set sent_at")) sent.push(params[0]);
      else assert.fail("Unexpected query");
    },
  } as unknown as PoolClient;
  const send: typeof fetch = async (_url, options) => {
    const token = JSON.parse(String(options?.body))[0].to;
    requests.push(token);
    if (token === "4") return new Response(null, { status: 503 });
    if (token === "6")
      return Response.json({
        data: [{ status: "error", details: { error: "DeviceNotRegistered" } }],
      });
    return Response.json({ data: [{ status: "ok" }] });
  };
  await deliverPendingPushes(client, buildingId, "America/New_York", {
    now: new Date("2026-12-06T05:00:00Z"),
    send,
  });
  assert.deepEqual(requests, ["1"]);
  await deliverPendingPushes(client, buildingId, "America/New_York", {
    now: new Date("2026-12-06T14:00:00Z"),
    send,
  });
  assert.deepEqual(requests, ["1", "4", "5", "6"]);
  assert.deepEqual(sent, ["cancel", "delivered"]);
  assert.deepEqual(skipped, ["quota", "no-token", "invalid"]);
  assert.deepEqual(pruned, ["6"]);
});
