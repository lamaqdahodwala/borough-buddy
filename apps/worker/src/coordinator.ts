import { planEvent } from "@boroughbuddy/agent";
import { agentPool, workerPool } from "@boroughbuddy/db";
import type {
  CuratedPlace,
  Interest,
  ResidentContext,
} from "@boroughbuddy/shared";
import { v7 } from "uuid";
import { z } from "zod";

type JsonObject = Record<string, unknown>;

function asCountMap<T extends string | number>(
  value: unknown,
  convertKey: (key: string) => T,
): Map<T, number> {
  if (typeof value !== "object" || value === null) return new Map();
  return new Map(
    Object.entries(value).map(([key, count]) => [
      convertKey(key),
      Number(count),
    ]),
  );
}

function toContext(value: JsonObject): ResidentContext {
  const places = Array.isArray(value.verifiedPlaces)
    ? (value.verifiedPlaces as CuratedPlace[])
    : [];
  return {
    buildingId: String(value.buildingId),
    timezone: String(value.timezone),
    eligibleResidentCount: Number(value.eligibleResidentCount ?? 0),
    interestCounts: asCountMap(value.interestCounts, (key) => key as Interest),
    availabilityCounts: asCountMap(value.availabilityCounts, Number),
    accessibilityNeeds: asCountMap(value.accessibilityCounts, String),
    groupSizePreference: Number(
      value.groupSizePreference ?? value.maximumGroupSize ?? 8,
    ),
    facilities: places.filter((place) => place.kind === "facility"),
    amenities: places.filter((place) => place.kind === "amenity"),
    recentCategoryCounts: asCountMap(value.recentCategoryCounts, String),
    repeatInterests: Array.isArray(value.repeatInterests)
      ? (value.repeatInterests as Interest[])
      : [],
    activeEventCount: Number(value.activeEventCount ?? 0),
    minimumGroupSize: Number(value.minimumGroupSize ?? 4),
    maximumGroupSize: Number(value.maximumGroupSize ?? 12),
    maximumActiveEvents: Number(value.maximumActiveEvents ?? 4),
    radiusMeters: Number(value.radiusMeters ?? 1200),
  };
}

function weekKey(date: Date): string {
  const value = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const day = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(value.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((value.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return value.getUTCFullYear() + "-W" + String(week).padStart(2, "0");
}

export async function coordinateBuilding(
  buildingId: string,
  now = new Date(),
): Promise<string | null> {
  if (process.env.GLOBAL_AGENT_ENABLED !== "true") return null;
  const runId = v7();
  const idempotencyKey = "building:" + buildingId + ":week:" + weekKey(now);
  const client = await agentPool.connect();
  let proposedEventId: string | null = null;
  try {
    await client.query("begin");
    await client.query("select set_config('app.building_id', $1, true)", [
      buildingId,
    ]);
    const contextResult = await client.query(
      "select public.get_agent_context($1) as context",
      [buildingId],
    );
    const rawContext = contextResult.rows[0]?.context as
      JsonObject | null | undefined;
    if (!rawContext) {
      await client.query("commit");
      return null;
    }
    const context = toContext(rawContext);
    const run = await client.query(
      "insert into agent_runs (id, building_id, idempotency_key, status, prompt_version, eligible_count, summary) values ($1, $2, $3, 'running', 'deterministic-v1', $4, '{}'::jsonb) on conflict (idempotency_key) do nothing returning id",
      [runId, buildingId, idempotencyKey, context.eligibleResidentCount],
    );
    if (run.rowCount === 0) {
      await client.query("commit");
      return null;
    }

    const result = planEvent(context, now);
    if (!result.proposal) {
      await client.query(
        "insert into agent_actions (id, building_id, agent_run_id, action, input_hash, outcome, reason_codes) values ($1, $2, $3, 'plan_event', $4, 'skipped', $5)",
        [v7(), buildingId, runId, result.inputHash, result.reasonCodes],
      );
      await client.query(
        "update agent_runs set status = 'skipped', summary = $2::jsonb, finished_at = now() where id = $1",
        [
          runId,
          JSON.stringify({
            reasonCodes: result.reasonCodes,
            eligibleResidentCount: context.eligibleResidentCount,
          }),
        ],
      );
      await client.query("commit");
      return null;
    }

    const eventPayload = {
      buildingId,
      agentRunId: runId,
      source: "agent",
      title: result.proposal.title,
      description: result.proposal.description,
      category: result.proposal.category,
      activityTags: result.proposal.activityTags,
      rationale: result.proposal.rationale,
      expectedAttendance: result.proposal.expectedAttendance,
      startsAt: result.proposal.startsAt.toISOString(),
      endsAt: result.proposal.endsAt.toISOString(),
      timezone: context.timezone,
      capacity: result.proposal.capacity,
      minParticipants: result.proposal.minParticipants,
      costCents: 0,
      amenityId:
        result.proposal.place.kind === "amenity"
          ? result.proposal.place.id
          : null,
      facilityId:
        result.proposal.place.kind === "facility"
          ? result.proposal.place.id
          : null,
    };
    const event = await client.query(
      "select public.prepare_agent_event($1::jsonb) as event_id",
      [JSON.stringify(eventPayload)],
    );
    proposedEventId = String(event.rows[0].event_id);
    await client.query(
      "insert into agent_actions (id, building_id, agent_run_id, action, input_hash, outcome, reason_codes) values ($1, $2, $3, 'propose_event', $4, 'proposed', '{}')",
      [v7(), buildingId, runId, result.inputHash],
    );
    await client.query(
      "update agent_runs set status = 'completed', summary = $2::jsonb, finished_at = now() where id = $1",
      [
        runId,
        JSON.stringify({
          eventId: proposedEventId,
          category: result.proposal.category,
          eligibleResidentCount: context.eligibleResidentCount,
        }),
      ],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    const safeCode =
      typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "planner_error";
    console.error("Agent planning failed with code " + safeCode);
    return null;
  } finally {
    client.release();
  }

  return proposedEventId;
}

export async function planEnabledBuildings(now = new Date()): Promise<void> {
  const enabled = await workerPool.query(
    "select id from public.worker_enabled_buildings order by id",
  );
  for (const row of enabled.rows) {
    const buildingId = String(row.id);
    const eventId = await coordinateBuilding(buildingId, now);
    if (eventId) console.info("A neighborhood gathering was coordinated.");
  }
}

export async function runLifecycleJobs(): Promise<void> {
  const buildings = await workerPool.query(
    "select id, timezone from public.worker_buildings order by id",
  );
  for (const building of buildings.rows) {
    await processBuildingLifecycle(
      String(building.id),
      String(building.timezone),
    );
  }
}

async function processBuildingLifecycle(
  buildingId: string,
  timezone: string,
): Promise<void> {
  const client = await workerPool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.building_id', $1, true)", [
      buildingId,
    ]);
    const due = await client.query(
      "select id, title, starts_at, ends_at, capacity, min_participants, status from events where building_id = $1 and status = 'published' and (ends_at <= now() or starts_at <= now() + interval '48 hours') order by starts_at for update",
      [buildingId],
    );
    for (const event of due.rows) {
      const eventId = String(event.id);
      const counts = await client.query(
        "select going_count from public.rsvp_counts($1, $2)",
        [eventId, buildingId],
      );
      const goingCount = Number(counts.rows[0]?.going_count ?? 0);
      const endsAt = new Date(event.ends_at);
      const startsAt = new Date(event.starts_at);

      if (endsAt.getTime() <= Date.now()) {
        await client.query(
          "update events set status = 'completed', updated_at = now() where id = $1 and building_id = $2 and status = 'published'",
          [eventId, buildingId],
        );
        await client.query(
          "insert into notifications (id, building_id, user_id, event_id, type, title, body, dedupe_key) select gen_random_uuid(), r.building_id, r.user_id, r.event_id, 'feedback', 'How did it go?', 'Share private feedback about the gathering. Only you can see your comment.', 'feedback:' || r.event_id::text || ':' || r.user_id::text from event_rsvps r where r.building_id = $1 and r.event_id = $2 and r.status = 'going' on conflict (dedupe_key) do nothing",
          [buildingId, eventId],
        );
        continue;
      }

      if (
        startsAt.getTime() > Date.now() &&
        startsAt.getTime() - Date.now() <= 48 * 60 * 60 * 1000 &&
        goingCount < Number(event.min_participants)
      ) {
        await client.query(
          "update events set status = 'cancelled', cancelled_at = now(), cancellation_reason = 'low_rsvp', updated_at = now() where id = $1 and building_id = $2 and status = 'published'",
          [eventId, buildingId],
        );
        await client.query(
          "insert into notifications (id, building_id, user_id, event_id, type, title, body, dedupe_key) select gen_random_uuid(), r.building_id, r.user_id, r.event_id, 'cancellation', 'Gathering cancelled', 'This gathering did not reach the minimum number of RSVPs, so it will not go ahead.', 'cancelled:' || r.event_id::text || ':' || r.user_id::text from event_rsvps r where r.building_id = $1 and r.event_id = $2 and r.status in ('going', 'waitlisted') on conflict (dedupe_key) do nothing",
          [buildingId, eventId],
        );
        continue;
      }

      if (startsAt.getTime() - Date.now() <= 24 * 60 * 60 * 1000) {
        await client.query(
          "insert into notifications (id, building_id, user_id, event_id, type, title, body, dedupe_key) select gen_random_uuid(), r.building_id, r.user_id, r.event_id, 'reminder', 'A gathering is coming up', 'Your neighborhood meetup is coming up. Open Borough Buddy to review the public meeting place.', 'reminder:' || r.event_id::text || ':' || r.user_id::text from event_rsvps r where r.building_id = $1 and r.event_id = $2 and r.status = 'going' on conflict (dedupe_key) do nothing",
          [buildingId, eventId],
        );
      }
    }

    const expiringInvitations = await client.query(
      "select e.id, e.title from events e where e.building_id = $1 and e.status = 'draft' and e.starts_at > now() and e.starts_at <= now() + interval '48 hours' and exists (select 1 from event_invites i where i.event_id = e.id and i.status in ('pending', 'accepted')) order by e.starts_at for update",
      [buildingId],
    );
    for (const event of expiringInvitations.rows) {
      const eventId = String(event.id);
      await client.query(
        "update events set status = 'cancelled', cancelled_at = now(), cancellation_reason = 'low_rsvp', updated_at = now() where id = $1 and building_id = $2 and status = 'draft'",
        [eventId, buildingId],
      );
      await client.query(
        "update event_invites set status = 'expired' where event_id = $1 and building_id = $2 and status = 'pending'",
        [eventId, buildingId],
      );
      await client.query(
        "insert into notifications (id, building_id, user_id, event_id, type, title, body, dedupe_key) select gen_random_uuid(), i.building_id, i.user_id, i.event_id, 'cancellation', 'Meetup not confirmed', 'The group did not receive enough yes responses by the RSVP deadline, so this gathering will not go ahead.', 'invite-cancelled:' || i.event_id::text || ':' || i.user_id::text from event_invites i where i.event_id = $1 and i.building_id = $2 and i.status in ('accepted', 'expired') on conflict (dedupe_key) do nothing",
        [eventId, buildingId],
      );
      await client.query(
        "insert into audit_log (id, building_id, actor_type, action, subject_type, subject_id, metadata) values (gen_random_uuid(), $1, 'system', 'event.invitation_quorum_missed', 'event', $2, '{}'::jsonb)",
        [buildingId, eventId],
      );
    }

    await client.query(
      "update event_invites i set status = 'expired' from events e where i.event_id = e.id and i.building_id = $1 and e.building_id = $1 and e.status = 'published' and i.status = 'pending' and i.expires_at <= now()",
      [buildingId],
    );

    const feedback = await client.query(
      "select building_id, event_id, user_id from public.worker_feedback_targets where building_id = $1",
      [buildingId],
    );
    for (const item of feedback.rows) {
      await client.query(
        "insert into notifications (id, building_id, user_id, event_id, type, title, body, dedupe_key) values (gen_random_uuid(), $1, $2, $3, 'feedback', 'How did it go?', 'Share private feedback about the gathering. Only you can see your comment.', 'feedback:' || $3::text || ':' || $2::text) on conflict (dedupe_key) do nothing",
        [buildingId, item.user_id, item.event_id],
      );
    }

    await client.query("commit");
    await client.query("select set_config('app.building_id', $1, false)", [
      buildingId,
    ]);
    await deliverPendingPushes(client, buildingId, timezone);
  } catch (error) {
    await client.query("rollback");
    console.error(
      "Event lifecycle processing failed with code " +
        (typeof error === "object" && error !== null && "code" in error
          ? String(error.code)
          : "lifecycle_error"),
    );
  } finally {
    await client
      .query("select set_config('app.building_id', '', false)")
      .catch(() => undefined);
    client.release();
  }
}

async function deliverPendingPushes(
  client: import("pg").PoolClient,
  buildingId: string,
  timezone: string,
): Promise<void> {
  const pending = await client.query(
    "select id, user_id, type, title, body, event_id from notifications where building_id = $1 and sent_at is null order by created_at asc limit 100",
    [buildingId],
  );
  const localHour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "hour")?.value ?? "0",
  );
  for (const notification of pending.rows) {
    if (
      notification.type !== "cancellation" &&
      (localHour >= 21 || localHour < 8)
    ) {
      continue;
    }
    const userId = String(notification.user_id);
    if (notification.type !== "cancellation") {
      const weekly = await client.query(
        "select count(*)::int as count from notifications where building_id = $1 and user_id = $2 and sent_at >= now() - interval '7 days' and type <> 'cancellation'",
        [buildingId, userId],
      );
      if (Number(weekly.rows[0]?.count ?? 0) >= 3) {
        await client.query(
          "update notifications set sent_at = now() where id = $1",
          [notification.id],
        );
        continue;
      }
    }
    const tokens = await client.query(
      "select token from push_tokens where building_id = $1 and user_id = $2 and active = true",
      [buildingId, userId],
    );
    if (tokens.rowCount === 0) {
      await client.query(
        "update notifications set sent_at = now() where id = $1",
        [notification.id],
      );
      continue;
    }
    const messages = tokens.rows.map((row) => ({
      to: row.token,
      sound: "default",
      title: notification.title,
      body: notification.body,
      data: {
        type: notification.type,
        eventId: notification.event_id,
      },
      priority: notification.type === "cancellation" ? "high" : "default",
    }));
    try {
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(process.env.EXPO_ACCESS_TOKEN
            ? { Authorization: "Bearer " + process.env.EXPO_ACCESS_TOKEN }
            : {}),
        },
        body: JSON.stringify(messages),
      });
      if (!response.ok) continue;
      const body = (await response.json()) as {
        data?: Array<{ status?: string; details?: { error?: string } }>;
      };
      const tickets = Array.isArray(body.data) ? body.data : [];
      for (let index = 0; index < tickets.length; index += 1) {
        if (tickets[index]?.details?.error === "DeviceNotRegistered") {
          await client.query(
            "update push_tokens set active = false, updated_at = now() where building_id = $1 and token = $2",
            [buildingId, tokens.rows[index]?.token],
          );
        }
      }
      if (
        tickets.length === 0 ||
        tickets.some((ticket) => ticket.status === "ok")
      ) {
        await client.query(
          "update notifications set sent_at = now() where id = $1",
          [notification.id],
        );
      }
    } catch {
      // A later lifecycle pass retries without exposing token or message data in logs.
    }
  }
}

export async function requestManualAgentRun(buildingId: string): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Manual coordinator runs are available only outside production",
    );
  }
  const id = zodUuid.safeParse(buildingId);
  if (!id.success) throw new Error("A valid building UUID is required");
  const exists = await workerPool.query(
    "select id from public.worker_enabled_buildings where id = $1",
    [buildingId],
  );
  if (exists.rowCount === 0) {
    throw new Error(
      "Enable the building agent and global agent flag before running it",
    );
  }
  await coordinateBuilding(buildingId);
}

const zodUuid = z.string().uuid();
