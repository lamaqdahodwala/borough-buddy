import { planEvent } from "@boroughbuddy/agent";
import { agentPool, workerPool } from "@boroughbuddy/db";
import { v7 } from "uuid";
import { z } from "zod";
import { parsePlanningContext, weekKey } from "./planning-context.js";
import { deliverPendingPushes } from "./push-delivery.js";

const policyRejections = new Set([
  "POLICY_REJECTED",
  "INSUFFICIENT_INVITEES",
  "INVALID_LOCATION",
  "UNVERIFIED_VENUE",
  "FACILITY_PERMISSION_REQUIRED",
]);

async function recordPlanningSkip(
  client: import("pg").PoolClient,
  buildingId: string,
  runId: string,
  inputHash: string,
  reasonCodes: string[],
): Promise<void> {
  await client.query(
    "insert into agent_actions (id, building_id, agent_run_id, action, input_hash, outcome, reason_codes) values ($1, $2, $3, 'plan_event', $4, 'skipped', $5)",
    [v7(), buildingId, runId, inputHash, reasonCodes],
  );
  await client.query(
    "update agent_runs set status = 'skipped', summary = $2::jsonb, finished_at = now() where id = $1",
    [runId, JSON.stringify({ reasonCodes })],
  );
  await client.query(
    "insert into audit_log (id, building_id, actor_type, action, subject_type, subject_id) values ($1, $2, 'agent', 'agent.planning_skipped', 'agent_run', $3)",
    [v7(), buildingId, runId],
  );
}

export async function coordinateBuilding(
  buildingId: string,
  now = new Date(),
  planningWeekAt = now,
): Promise<string | null> {
  if (process.env.GLOBAL_AGENT_ENABLED !== "true") return null;
  const runId = v7();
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
    const rawContext: unknown = contextResult.rows[0]?.context;
    if (rawContext == null) {
      await client.query("commit");
      return null;
    }
    const context = parsePlanningContext(rawContext, buildingId);
    if (!context) throw new Error("invalid_planning_context");
    const idempotencyKey =
      "building:" +
      buildingId +
      ":week:" +
      weekKey(planningWeekAt, context.timezone);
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
      await recordPlanningSkip(
        client,
        buildingId,
        runId,
        result.inputHash,
        result.reasonCodes,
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
    await client.query("savepoint proposal");
    try {
      const event = await client.query(
        "select public.prepare_agent_event($1::jsonb) as event_id",
        [JSON.stringify(eventPayload)],
      );
      proposedEventId = z.uuid().parse(event.rows[0]?.event_id);
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("code" in error) ||
        error.code !== "P0001" ||
        !policyRejections.has(error.message)
      )
        throw error;
      await client.query("rollback to savepoint proposal");
      await recordPlanningSkip(client, buildingId, runId, result.inputHash, [
        error.message,
      ]);
      await client.query("commit");
      return null;
    }
    await client.query("release savepoint proposal");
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
    await client.query("rollback").catch(() => undefined);
    const code = z
      .object({ code: z.string().regex(/^[A-Z0-9]{5}$/) })
      .safeParse(error);
    const reason =
      error instanceof Error && error.message === "invalid_planning_context"
        ? error.message
        : code.success
          ? code.data.code
          : "planner_error";
    throw new Error("Agent planning failed: " + reason);
  } finally {
    client.release();
  }

  return proposedEventId;
}

export async function planEnabledBuildings(
  now = new Date(),
  planningWeekAt = now,
): Promise<void> {
  if (process.env.GLOBAL_AGENT_ENABLED !== "true") return;
  const enabled = await workerPool.query(
    "select id from public.worker_enabled_buildings order by id",
  );
  let failure: unknown;
  for (const row of enabled.rows) {
    try {
      const eventId = await coordinateBuilding(
        String(row.id),
        now,
        planningWeekAt,
      );
      if (eventId) console.info("A neighborhood gathering was coordinated.");
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure) throw failure;
}

export async function runLifecycleJobs(): Promise<void> {
  const buildings = await workerPool.query(
    "select id, timezone from public.worker_buildings order by id",
  );
  let failure: unknown;
  for (const building of buildings.rows) {
    try {
      await processBuildingLifecycle(
        String(building.id),
        String(building.timezone),
      );
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure) throw failure;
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
      "select id, title, starts_at, ends_at, capacity, min_participants, status from events where building_id = $1 and status = 'published' and (ends_at <= now() or starts_at <= now() + interval '48 hours') order by starts_at, id for update",
      [buildingId],
    );
    const now = Date.now();
    for (const event of due.rows) {
      const eventId = String(event.id);
      const counts = await client.query(
        "select going_count from public.rsvp_counts($1, $2)",
        [eventId, buildingId],
      );
      const goingCount = Number(counts.rows[0]?.going_count ?? 0);
      const endsAt = new Date(event.ends_at);
      const startsAt = new Date(event.starts_at);

      if (endsAt.getTime() <= now) {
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
        startsAt.getTime() > now &&
        startsAt.getTime() - now <= 48 * 60 * 60 * 1000 &&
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

      if (
        startsAt.getTime() > now &&
        startsAt.getTime() - now <= 24 * 60 * 60 * 1000
      ) {
        await client.query(
          "insert into notifications (id, building_id, user_id, event_id, type, title, body, dedupe_key) select gen_random_uuid(), r.building_id, r.user_id, r.event_id, 'reminder', 'A gathering is coming up', 'Your neighborhood meetup is coming up. Open Borough Buddy to review the public meeting place.', 'reminder:' || r.event_id::text || ':' || r.user_id::text from event_rsvps r where r.building_id = $1 and r.event_id = $2 and r.status = 'going' on conflict (dedupe_key) do nothing",
          [buildingId, eventId],
        );
      }
    }

    const expiringInvitations = await client.query(
      "select e.id, e.title from events e where e.building_id = $1 and e.status = 'draft' and e.starts_at <= now() + interval '48 hours' and exists (select 1 from event_invites i where i.event_id = e.id and i.building_id = e.building_id) order by e.starts_at, e.id for update",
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
    await client.query("begin");
    await client.query("select set_config('app.building_id', $1, true)", [
      buildingId,
    ]);
    const deliveryLock = await client.query(
      "select pg_try_advisory_xact_lock(hashtextextended('borough-push:' || $1, 0)) as acquired",
      [buildingId],
    );
    if (deliveryLock.rows[0]?.acquired) {
      await deliverPendingPushes(client, buildingId, timezone);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    const code = z
      .object({ code: z.string().regex(/^[A-Z0-9]{5}$/) })
      .safeParse(error);
    throw new Error(
      "Event lifecycle processing failed: " +
        (code.success ? code.data.code : "lifecycle_error"),
    );
  } finally {
    client.release();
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
  if (process.env.GLOBAL_AGENT_ENABLED !== "true") {
    throw new Error("Enable the global agent flag before running it");
  }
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
