import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { PoolClient } from "pg";
import { apiPool } from "@boroughbuddy/db";
import { feedbackInputSchema, profileInputSchema } from "@boroughbuddy/shared";
import { requireResident, type AuthenticatedRequest } from "./context.js";
import { v7 } from "uuid";
import { z } from "zod";

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function withUserContext<T>(
  userId: string,
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await apiPool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    const result = await callback(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function withMember<T>(
  userId: string,
  callback: (client: PoolClient, buildingId: string) => Promise<T>,
): Promise<T> {
  return withUserContext(userId, async (client) => {
    const membership = await client.query(
      "select building_id from memberships where user_id = $1 and active = true limit 1",
      [userId],
    );
    const buildingId = membership.rows[0]?.building_id as string | undefined;
    if (!buildingId) {
      throw new HttpError(
        403,
        "MEMBERSHIP_REQUIRED",
        "Join your building first.",
      );
    }
    await client.query("select set_config('app.building_id', $1, true)", [
      buildingId,
    ]);
    return callback(client, buildingId);
  });
}

async function residentId(
  request: AuthenticatedRequest,
  reply: FastifyReply,
): Promise<string | null> {
  return requireResident(request, reply);
}

function problem(
  reply: FastifyReply,
  status: number,
  code: string,
  title: string,
  detail?: string,
) {
  return reply
    .code(status)
    .type("application/problem+json")
    .send({
      type: "about:blank",
      title,
      status,
      code,
      ...(detail ? { detail } : {}),
    });
}

function handleRouteError(reply: FastifyReply, error: unknown) {
  if (error instanceof HttpError) {
    return problem(reply, error.status, error.code, error.message);
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P0001"
  ) {
    return problem(
      reply,
      400,
      "INVALID_INVITE",
      "This invite code is not valid.",
    );
  }
  throw error;
}

const buildingParams = z.object({ id: z.string().uuid() });
const eventParams = z.object({ id: z.string().uuid() });
const inviteBody = z.object({ inviteCode: z.string().trim().min(8).max(100) });
const notificationParams = z.object({ id: z.string().uuid() });
const pushBody = z.object({
  token: z.string().min(20).max(255),
  platform: z.enum(["ios", "android"]),
});
const eventMessageBody = z.object({ body: z.string().trim().min(1).max(500) });
const eventReportBody = z.object({
  targetUserId: z.string().uuid().nullable().optional(),
  category: z.enum(["safety", "harassment", "spam", "inappropriate", "other"]),
  details: z.string().trim().max(1000).optional(),
});

async function requireBuildingMatch(
  client: PoolClient,
  memberBuildingId: string,
  requestedBuildingId: string,
): Promise<void> {
  if (memberBuildingId !== requestedBuildingId) {
    throw new HttpError(404, "NOT_FOUND", "This page could not be found.");
  }
  const exists = await client.query(
    "select id from buildings where id = $1 and active = true",
    [requestedBuildingId],
  );
  if (exists.rowCount === 0) {
    throw new HttpError(404, "NOT_FOUND", "This page could not be found.");
  }
}

function eventRows(client: PoolClient, userId: string, buildingId: string) {
  return client.query(
    "select e.id, e.title, e.description, e.category, e.starts_at, e.ends_at, e.timezone, e.status, e.capacity, e.min_participants, case when e.status = 'draft' then public.event_invitation_accept_count(e.id, e.building_id) else coalesce(c.going_count, 0)::int end as going_count, mine.status as my_rsvp, (select i.status from event_invites i where i.event_id = e.id and i.user_id = $1 limit 1) as my_invitation, exists (select 1 from event_attendance ea where ea.event_id = e.id and ea.user_id = $1) as feedback_submitted, coalesce(a.name, f.name, e.custom_place_label, 'Meeting place') as venue_name, coalesce(a.address, b.name) as venue_address, coalesce(a.neighborhood, pa.name) as neighborhood, case when a.id is not null then 'amenity' when f.id is not null then 'facility' else 'amenity' end as venue_kind, coalesce(a.accessibility, f.accessibility, '{}') as accessibility from events e join buildings b on b.id = e.building_id join pilot_areas pa on pa.id = b.pilot_area_id left join amenities a on a.id = e.amenity_id left join facilities f on f.id = e.facility_id left join lateral public.rsvp_counts(e.id, e.building_id) c on true left join event_rsvps mine on mine.event_id = e.id and mine.user_id = $1 where e.building_id = $2",
    [userId, buildingId],
  );
}

import { shapeEvent } from "./event-shape.js";
export function registerRoutes(app: FastifyInstance): void {
  app.get("/api/me", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    try {
      const result = await withMember(userId, async (client, buildingId) => {
        const [building, profile] = await Promise.all([
          client.query(
            "select b.id, b.name, b.timezone, p.name as neighborhood from buildings b join pilot_areas p on p.id = b.pilot_area_id where b.id = $1",
            [buildingId],
          ),
          client.query(
            "select first_name, social_style, max_group_size, max_walk_minutes, opted_in_to_planning, consent_version, accessibility_needs from resident_profiles where building_id = $1 and user_id = $2",
            [buildingId, userId],
          ),
        ]);
        const interests = await client.query(
          "select interest from resident_interests where building_id = $1 and user_id = $2 order by interest",
          [buildingId, userId],
        );
        const availability = await client.query(
          "select weekday, start_minute, end_minute from availability_windows where building_id = $1 and user_id = $2 order by weekday, start_minute",
          [buildingId, userId],
        );
        const row = profile.rows[0];
        return {
          resident: {
            id: userId,
            firstName: row?.first_name ?? null,
            interests: interests.rows.map((item) => item.interest),
            accessibilityNeeds: row?.accessibility_needs ?? [],
            socialStyle: row?.social_style ?? null,
            availability: availability.rows.map((item) => ({
              weekday: item.weekday,
              startMinute: item.start_minute,
              endMinute: item.end_minute,
            })),
            maxGroupSize: row?.max_group_size ?? 8,
            maxWalkMinutes: row?.max_walk_minutes ?? 15,
            optedInToPlanning: row?.opted_in_to_planning ?? false,
            onboardingComplete: Boolean(row),
          },
          building: building.rows[0] ?? null,
        };
      });
      return reply.send({ data: result });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/buildings/join", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const parsed = inviteBody.safeParse(request.body);
    if (!parsed.success) {
      return problem(
        reply,
        400,
        "INVALID_REQUEST",
        "Enter a valid invite code.",
      );
    }
    try {
      const codeHash = createHash("sha256")
        .update(parsed.data.inviteCode.toUpperCase())
        .digest("hex");
      const result = await withUserContext(userId, async (client) => {
        const joined = await client.query(
          "select public.redeem_invite($1, $2) as building_id",
          [codeHash, userId],
        );
        const buildingId = joined.rows[0]?.building_id as string;
        await client.query("select set_config('app.building_id', $1, true)", [
          buildingId,
        ]);
        const building = await client.query(
          "select b.id, b.name, b.timezone, p.name as neighborhood from buildings b join pilot_areas p on p.id = b.pilot_area_id where b.id = $1 and b.active = true",
          [buildingId],
        );
        if (!building.rows[0]) {
          throw new HttpError(
            404,
            "NOT_FOUND",
            "This invite is no longer available.",
          );
        }
        await client.query(
          "insert into audit_log (id, building_id, actor_type, actor_id, action, subject_type, subject_id, request_id, metadata) values ($1, $2, 'resident', $3, 'membership.joined', 'building', $2, $4, '{}'::jsonb)",
          [v7(), buildingId, userId, request.id],
        );
        return { building: building.rows[0] };
      });
      return reply.code(201).send({ data: result });
    } catch (error) {
      if (error instanceof HttpError) return handleRouteError(reply, error);
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P0001"
      ) {
        return problem(
          reply,
          400,
          "INVALID_INVITE",
          "This invite code is not valid.",
        );
      }
      request.log.error({ err: error }, "Invite redemption failed");
      return problem(
        reply,
        500,
        "INTERNAL_ERROR",
        "Could not join this community.",
      );
    }
  });

  app.get("/api/buildings/:id", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = buildingParams.safeParse(request.params);
    if (!params.success)
      return problem(reply, 404, "NOT_FOUND", "This page could not be found.");
    try {
      const result = await withMember(userId, async (client, buildingId) => {
        await requireBuildingMatch(client, buildingId, params.data.id);
        const building = await client.query(
          "select b.id, b.name, b.timezone, p.name as neighborhood from buildings b join pilot_areas p on p.id = b.pilot_area_id where b.id = $1",
          [buildingId],
        );
        return building.rows[0];
      });
      return reply.send({ data: result });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.get("/api/buildings/:id/events", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = buildingParams.safeParse(request.params);
    if (!params.success)
      return problem(reply, 404, "NOT_FOUND", "This page could not be found.");
    const query = z
      .object({ status: z.enum(["upcoming", "past"]).default("upcoming") })
      .safeParse(request.query);
    if (!query.success)
      return problem(reply, 400, "INVALID_REQUEST", "Invalid event filter.");
    try {
      const result = await withMember(userId, async (client, buildingId) => {
        await requireBuildingMatch(client, buildingId, params.data.id);
        const all = await eventRows(client, userId, buildingId);
        const upcoming = query.data.status === "upcoming";
        const rows = all.rows.filter((row) =>
          upcoming
            ? (row.status === "published" ||
                (row.status === "draft" &&
                  ["pending", "accepted"].includes(
                    row.my_invitation as string,
                  ))) &&
              new Date(row.ends_at).getTime() > Date.now()
            : ["completed", "cancelled"].includes(row.status as string),
        );
        return rows.map((row) => shapeEvent(row));
      });
      return reply.send({ data: result });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.get("/api/events/:id", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    if (!params.success)
      return problem(reply, 404, "NOT_FOUND", "This page could not be found.");
    try {
      const result = await withMember(userId, async (client, buildingId) => {
        const all = await eventRows(client, userId, buildingId);
        const row = all.rows.find((item) => item.id === params.data.id);
        if (!row)
          throw new HttpError(
            404,
            "NOT_FOUND",
            "This gathering could not be found.",
          );
        return shapeEvent(row);
      });
      return reply.send({ data: result });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.put("/api/me/profile", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const parsed = profileInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return problem(
        reply,
        400,
        "INVALID_PROFILE",
        "Check your profile details and try again.",
      );
    }
    try {
      await withMember(userId, async (client, buildingId) => {
        const profile = parsed.data;
        await client.query(
          "insert into resident_profiles (building_id, user_id, first_name, adult_confirmed_at, social_style, max_group_size, max_walk_minutes, opted_in_to_planning, consent_version, accessibility_needs, updated_at) values ($1, $2, $3, now(), $4, $5, $6, $7, $8, $9, now()) on conflict (building_id, user_id) do update set first_name = excluded.first_name, social_style = excluded.social_style, max_group_size = excluded.max_group_size, max_walk_minutes = excluded.max_walk_minutes, opted_in_to_planning = excluded.opted_in_to_planning, consent_version = excluded.consent_version, accessibility_needs = excluded.accessibility_needs, updated_at = now()",
          [
            buildingId,
            userId,
            profile.firstName,
            profile.socialStyle,
            profile.maxGroupSize,
            profile.maxWalkMinutes,
            profile.optedInToPlanning,
            profile.consentVersion,
            profile.accessibilityNeeds,
          ],
        );
        await client.query(
          "delete from resident_interests where building_id = $1 and user_id = $2",
          [buildingId, userId],
        );
        await client.query(
          "insert into resident_interests (building_id, user_id, interest) select $1, $2, value from unnest($3::text[]) as value",
          [buildingId, userId, profile.interests],
        );
        await client.query(
          "delete from availability_windows where building_id = $1 and user_id = $2",
          [buildingId, userId],
        );
        await client.query(
          "insert into availability_windows (id, building_id, user_id, weekday, start_minute, end_minute) select gen_random_uuid(), $1, $2, (item->>'weekday')::int, (item->>'startMinute')::int, (item->>'endMinute')::int from jsonb_array_elements($3::jsonb) as item",
          [buildingId, userId, JSON.stringify(profile.availability)],
        );
        await client.query(
          "insert into audit_log (id, building_id, actor_type, actor_id, action, subject_type, subject_id, request_id, metadata) values ($1, $2, 'resident', $3, 'profile.updated', 'resident_profile', $3, $4, '{}'::jsonb)",
          [v7(), buildingId, userId, request.id],
        );
      });
      return reply.send({ data: { saved: true } });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/events/:id/rsvp", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    if (!params.success)
      return problem(reply, 404, "NOT_FOUND", "This page could not be found.");
    try {
      const result = await withMember(userId, async (client, buildingId) => {
        const event = await client.query(
          "select id, capacity, starts_at, status from events where id = $1 and building_id = $2 for update",
          [params.data.id, buildingId],
        );
        const row = event.rows[0];
        if (!row || row.status !== "published") {
          throw new HttpError(
            404,
            "NOT_FOUND",
            "This gathering could not be found.",
          );
        }
        if (
          new Date(row.starts_at).getTime() - Date.now() <=
          48 * 60 * 60 * 1000
        ) {
          throw new HttpError(
            409,
            "RSVP_CLOSED",
            "RSVPs have closed for this gathering.",
          );
        }
        const current = await client.query(
          "select status from event_rsvps where event_id = $1 and user_id = $2",
          [params.data.id, userId],
        );
        const currentStatus = current.rows[0]?.status as string | undefined;
        if (currentStatus === "going" || currentStatus === "waitlisted") {
          return { status: currentStatus };
        }
        const counts = await client.query(
          "select going_count from public.rsvp_counts($1, $2)",
          [params.data.id, buildingId],
        );
        const status =
          Number(counts.rows[0]?.going_count ?? 0) < row.capacity
            ? "going"
            : "waitlisted";
        await client.query(
          "insert into event_rsvps (id, building_id, event_id, user_id, status) values ($1, $2, $3, $4, $5) on conflict (event_id, user_id) do update set status = excluded.status, updated_at = now()",
          [v7(), buildingId, params.data.id, userId, status],
        );
        await client.query(
          "insert into audit_log (id, building_id, actor_type, actor_id, action, subject_type, subject_id, request_id, metadata) values ($1, $2, 'resident', $3, 'event.rsvp', 'event', $4, $5, jsonb_build_object('status', $6))",
          [v7(), buildingId, userId, params.data.id, request.id, status],
        );
        return { status };
      });
      return reply.send({ data: result });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.delete("/api/events/:id/rsvp", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    if (!params.success)
      return problem(reply, 404, "NOT_FOUND", "This page could not be found.");
    try {
      const result = await withMember(userId, async (client, buildingId) => {
        const cancelled = await client.query(
          "select public.cancel_event_rsvp($1, $2, $3) as promoted",
          [params.data.id, userId, buildingId],
        );
        if (!cancelled.rows[0]) {
          throw new HttpError(
            404,
            "NOT_FOUND",
            "This RSVP could not be found.",
          );
        }
        await client.query(
          "insert into audit_log (id, building_id, actor_type, actor_id, action, subject_type, subject_id, request_id, metadata) values ($1, $2, 'resident', $3, 'event.rsvp_cancelled', 'event', $4, $5, '{}'::jsonb)",
          [v7(), buildingId, userId, params.data.id, request.id],
        );
        return {
          cancelled: true,
          waitlistPromoted: cancelled.rows[0].promoted,
        };
      });
      return reply.send({ data: result });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/events/:id/invitation", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    const body = z
      .object({ response: z.enum(["accepted", "declined"]) })
      .safeParse(request.body);
    if (!params.success)
      return problem(
        reply,
        404,
        "NOT_FOUND",
        "This invitation could not be found.",
      );
    if (!body.success)
      return problem(
        reply,
        400,
        "INVALID_RESPONSE",
        "Choose whether to accept or decline.",
      );
    try {
      const result = await withMember(userId, async (client) => {
        const response = await client.query(
          "select public.respond_to_event_invite($1, $2) as result",
          [params.data.id, body.data.response],
        );
        return response.rows[0]?.result as {
          status: string;
          eventStatus: string;
          confirmed: boolean;
          rsvpStatus: string | null;
        };
      });
      if (result.status === "expired") {
        return problem(
          reply,
          409,
          "INVITATION_EXPIRED",
          "This invitation has expired.",
        );
      }
      return reply.send({ data: result });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error) {
        if (error.code === "P0002")
          return problem(
            reply,
            404,
            "NOT_FOUND",
            "This invitation could not be found.",
          );
        if (error.code === "P0001")
          return problem(
            reply,
            409,
            "INVITATION_CLOSED",
            "This invitation can no longer be changed.",
          );
      }
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/events/:id/invitation/withdraw", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    if (!params.success)
      return problem(
        reply,
        404,
        "NOT_FOUND",
        "This invitation could not be found.",
      );
    try {
      await withMember(userId, (client) =>
        client.query("select public.withdraw_event_invitation($1)", [
          params.data.id,
        ]),
      );
      return reply.send({ data: { withdrawn: true } });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P0001"
      ) {
        return problem(
          reply,
          409,
          "INVITATION_CLOSED",
          "This invitation can no longer be withdrawn.",
        );
      }
      return handleRouteError(reply, error);
    }
  });

  app.get("/api/events/:id/messages", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    if (!params.success)
      return problem(
        reply,
        404,
        "NOT_FOUND",
        "This gathering could not be found.",
      );
    try {
      const messages = await withMember(userId, async (client, buildingId) => {
        const access = await client.query(
          "select public.can_access_event_chat($1, $2) as allowed",
          [params.data.id, buildingId],
        );
        if (!access.rows[0]?.allowed)
          throw new HttpError(
            404,
            "NOT_FOUND",
            "This group chat could not be found.",
          );
        const result = await client.query(
          "select * from public.get_event_chat_messages($1)",
          [params.data.id],
        );
        return result.rows.reverse().map((row) => ({
          id: row.message_id,
          senderId: row.sender_id,
          senderName: row.sender_name,
          body: row.body,
          createdAt: new Date(row.created_at).toISOString(),
          isMine: row.is_mine,
        }));
      });
      return reply.send({ data: messages });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/events/:id/messages", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    const parsed = eventMessageBody.safeParse(request.body);
    if (!params.success)
      return problem(
        reply,
        404,
        "NOT_FOUND",
        "This gathering could not be found.",
      );
    if (!parsed.success)
      return problem(
        reply,
        400,
        "INVALID_MESSAGE",
        "Messages must be between 1 and 500 characters.",
      );
    try {
      const messageId = await withMember(userId, async (client) => {
        const result = await client.query(
          "select public.send_event_chat_message($1, $2) as id",
          [params.data.id, parsed.data.body],
        );
        return result.rows[0]?.id;
      });
      return reply.code(201).send({ data: { id: messageId } });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P0002"
      ) {
        return problem(
          reply,
          404,
          "NOT_FOUND",
          "This group chat could not be found.",
        );
      }
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/events/:id/report", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    const parsed = eventReportBody.safeParse(request.body);
    if (!params.success)
      return problem(
        reply,
        404,
        "NOT_FOUND",
        "This gathering could not be found.",
      );
    if (!parsed.success)
      return problem(
        reply,
        400,
        "INVALID_REPORT",
        "Choose a report reason and try again.",
      );
    try {
      const reportId = await withMember(userId, async (client) => {
        const result = await client.query(
          "select public.report_event_participant($1, $2, $3, $4) as id",
          [
            params.data.id,
            parsed.data.targetUserId ?? null,
            parsed.data.category,
            parsed.data.details ?? null,
          ],
        );
        return result.rows[0]?.id;
      });
      return reply.code(201).send({ data: { submitted: true, id: reportId } });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P0002"
      ) {
        return problem(
          reply,
          404,
          "NOT_FOUND",
          "This participant could not be found.",
        );
      }
      return handleRouteError(reply, error);
    }
  });

  app.post(
    "/api/events/:id/participants/:userId/block",
    async (request, reply) => {
      const userId = await residentId(request as AuthenticatedRequest, reply);
      if (!userId) return;
      const params = z
        .object({ id: z.string().uuid(), userId: z.string().uuid() })
        .safeParse(request.params);
      if (!params.success)
        return problem(
          reply,
          404,
          "NOT_FOUND",
          "This participant could not be found.",
        );
      try {
        await withMember(userId, (client) =>
          client.query("select public.block_event_participant($1, $2)", [
            params.data.id,
            params.data.userId,
          ]),
        );
        return reply.code(201).send({ data: { blocked: true } });
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "P0002"
        ) {
          return problem(
            reply,
            404,
            "NOT_FOUND",
            "This participant could not be found.",
          );
        }
        return handleRouteError(reply, error);
      }
    },
  );

  app.post("/api/events/:id/feedback", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = eventParams.safeParse(request.params);
    if (!params.success)
      return problem(reply, 404, "NOT_FOUND", "This page could not be found.");
    const parsed = feedbackInputSchema.safeParse(request.body);
    if (!parsed.success)
      return problem(
        reply,
        400,
        "INVALID_FEEDBACK",
        "Check your feedback and try again.",
      );
    try {
      await withMember(userId, async (client, buildingId) => {
        const event = await client.query(
          "select ends_at, status from events where id = $1 and building_id = $2",
          [params.data.id, buildingId],
        );
        const row = event.rows[0];
        if (
          !row ||
          row.status !== "completed" ||
          new Date(row.ends_at).getTime() > Date.now()
        ) {
          throw new HttpError(
            409,
            "FEEDBACK_NOT_READY",
            "Feedback opens after the gathering ends.",
          );
        }
        const rsvp = await client.query(
          "select status from event_rsvps where event_id = $1 and user_id = $2",
          [params.data.id, userId],
        );
        if (rsvp.rows[0]?.status !== "going") {
          throw new HttpError(
            403,
            "ATTENDANCE_REQUIRED",
            "Only attendees can leave feedback.",
          );
        }
        await client.query(
          "insert into event_attendance (id, building_id, event_id, user_id, attended) values ($1, $2, $3, $4, $5) on conflict (event_id, user_id) do update set attended = excluded.attended, updated_at = now()",
          [v7(), buildingId, params.data.id, userId, parsed.data.attended],
        );
        if (parsed.data.attended) {
          await client.query(
            "insert into event_feedback (id, building_id, event_id, user_id, enjoyment, felt_safe, would_meet_again, comment) values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (event_id, user_id) do update set enjoyment = excluded.enjoyment, felt_safe = excluded.felt_safe, would_meet_again = excluded.would_meet_again, comment = excluded.comment",
            [
              v7(),
              buildingId,
              params.data.id,
              userId,
              parsed.data.enjoyment,
              parsed.data.feltSafe,
              parsed.data.wouldMeetAgain,
              parsed.data.comment ?? null,
            ],
          );
        } else {
          await client.query(
            "delete from event_feedback where event_id = $1 and user_id = $2",
            [params.data.id, userId],
          );
        }
        await client.query(
          "insert into audit_log (id, building_id, actor_type, actor_id, action, subject_type, subject_id, request_id, metadata) values ($1, $2, 'resident', $3, 'event.feedback_submitted', 'event', $4, $5, '{}'::jsonb)",
          [v7(), buildingId, userId, params.data.id, request.id],
        );
      });
      return reply.code(201).send({ data: { saved: true } });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.get("/api/me/notifications", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    try {
      const notifications = await withMember(
        userId,
        async (client, buildingId) => {
          const result = await client.query(
            "select id, type, title, body, event_id, created_at, read_at from notifications where building_id = $1 and user_id = $2 order by created_at desc limit 50",
            [buildingId, userId],
          );
          return result.rows.map((row) => ({
            id: row.id,
            type: row.type,
            title: row.title,
            body: row.body,
            eventId: row.event_id,
            createdAt: new Date(row.created_at).toISOString(),
            readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
          }));
        },
      );
      return reply.send({ data: notifications });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/me/notifications/:id/read", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const params = notificationParams.safeParse(request.params);
    if (!params.success)
      return problem(
        reply,
        404,
        "NOT_FOUND",
        "This notification could not be found.",
      );
    try {
      const changed = await withMember(userId, async (client, buildingId) => {
        const result = await client.query(
          "update notifications set read_at = coalesce(read_at, now()) where id = $1 and user_id = $2 and building_id = $3 returning id",
          [params.data.id, userId, buildingId],
        );
        return result.rows.length > 0;
      });
      if (!changed)
        return problem(
          reply,
          404,
          "NOT_FOUND",
          "This notification could not be found.",
        );
      return reply.send({ data: { read: true } });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.post("/api/me/push-tokens", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const parsed = pushBody.safeParse(request.body);
    if (
      !parsed.success ||
      !parsed.data.token.startsWith("ExponentPushToken[")
    ) {
      return problem(
        reply,
        400,
        "INVALID_PUSH_TOKEN",
        "This device token is not valid.",
      );
    }
    try {
      await withMember(userId, async (client, buildingId) => {
        await client.query(
          "insert into push_tokens (id, building_id, user_id, token, platform, active) values ($1, $2, $3, $4, $5, true) on conflict (token) do update set active = true, updated_at = now()",
          [v7(), buildingId, userId, parsed.data.token, parsed.data.platform],
        );
      });
      return reply.code(201).send({ data: { saved: true } });
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });

  app.delete("/api/me/push-tokens", async (request, reply) => {
    const userId = await residentId(request as AuthenticatedRequest, reply);
    if (!userId) return;
    const parsed = z
      .object({ token: z.string().min(20).max(255) })
      .safeParse(request.body);
    if (!parsed.success)
      return problem(
        reply,
        400,
        "INVALID_PUSH_TOKEN",
        "This device token is not valid.",
      );
    try {
      await withMember(userId, async (client, buildingId) => {
        await client.query(
          "update push_tokens set active = false, updated_at = now() where user_id = $1 and building_id = $2 and token = $3",
          [userId, buildingId, parsed.data.token],
        );
      });
      return reply.code(204).send();
    } catch (error) {
      return handleRouteError(reply, error);
    }
  });
}
