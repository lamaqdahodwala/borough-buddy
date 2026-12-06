import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { v7 } from "uuid";
import { z } from "zod";

const connectionString = process.env.MIGRATIONS_DATABASE_URL;
if (!connectionString) throw new Error("MIGRATIONS_DATABASE_URL is required");
const pool = new Pool({
  connectionString,
  max: 1,
  application_name: "borough-buddy-operator",
});
const operatorArgs = process.argv.slice(2);
if (operatorArgs[0] === "--") operatorArgs.shift();
const [command, ...args] = operatorArgs;
const weekdays = new Set([
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
]);
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const openHoursSchema = z
  .record(z.string(), z.object({ open: timeSchema, close: timeSchema }))
  .superRefine((value, context) => {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Add at least one day of opening hours",
      });
    }
    for (const [day, hours] of entries) {
      if (!weekdays.has(day)) {
        context.addIssue({
          code: "custom",
          message: "Use lowercase weekday names",
        });
      }
      if (hours.open >= hours.close) {
        context.addIssue({
          code: "custom",
          message: "Opening must be before closing",
        });
      }
    }
  });

function required(index: number, label: string): string {
  const value = args[index];
  if (!value) throw new Error("Missing " + label);
  return value;
}

function numberArg(index: number, label: string): number {
  const value = Number(required(index, label));
  if (!Number.isFinite(value)) throw new Error(label + " must be a number");
  return value;
}

function csv(value: string | undefined): string[] {
  return value
    ? value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    : [];
}

type PilotCheck = {
  label: string;
  ready: boolean;
  detail: string;
};

function printPilotChecks(
  checks: PilotCheck[],
  buildingAgentEnabled: boolean,
): void {
  for (const check of checks) {
    console.info(
      `${check.ready ? "READY" : "BLOCKED"} ${check.label}: ${check.detail}`,
    );
  }
  console.info(
    `BUILDING PLANNING ${buildingAgentEnabled ? "ON" : "OFF"}; GLOBAL PLANNING ${process.env.GLOBAL_AGENT_ENABLED === "true" ? "ON" : "OFF"}`,
  );
  console.info(
    "Keep both planning switches off until data review, deployment checks, and the pilot owner’s go-live review are complete.",
  );
  console.info(
    "The preflight does not change pilot data or settings; its operator audit entry is recorded. It cannot verify a human venue review, resident consent, deployed secrets, email delivery, or physical-device push.",
  );
}

async function pilotStatus(): Promise<void> {
  const buildingId = z.string().uuid().parse(required(0, "building UUID"));
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query(
      `select b.id, b.active, s.agent_enabled, s.min_group_size, s.radius_meters,
      pa.nta_code, pa.name as area_name,
      coalesce(pa.boundary_geojson is not null and
        ST_IsValid(ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326)), false) as boundary_valid,
      coalesce(pa.boundary_geojson is not null and
        ST_Covers(ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326), b.location::geometry), false) as building_inside,
      (select count(*)::int from resident_profiles rp
        where rp.building_id = b.id and rp.opted_in_to_planning and rp.adult_confirmed_at is not null) as opted_in_adults,
      coalesce((select max(n)::int from (
        select count(*)::int as n from resident_interests ri
        join resident_profiles rp using (building_id, user_id)
        where ri.building_id = b.id and rp.opted_in_to_planning
        group by ri.interest
      ) cohorts), 0) as largest_interest_cohort,
      coalesce((select max(n)::int from (
        select count(distinct aw.user_id)::int as n from availability_windows aw
        join resident_profiles rp using (building_id, user_id)
        where aw.building_id = b.id and rp.opted_in_to_planning
        group by aw.weekday
      ) cohorts), 0) as largest_available_day_cohort,
      (select count(*)::int from amenities a
        where a.building_id = b.id and a.verification_status = 'verified'
          and (a.expires_at is null or a.expires_at > now()) and a.public_access
          and a.cost_cents = 0 and cardinality(a.restrictions) = 0 and a.open_hours is not null
          and ST_DWithin(a.location, b.location, s.radius_meters)
          and ST_Covers(ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326), a.location::geometry)
          and not exists (select 1 from resident_profiles rp
            where rp.building_id = b.id and rp.opted_in_to_planning
              and ST_Distance(a.location, b.location) > rp.max_walk_minutes * 80)
          and not exists (select 1 from resident_profiles rp
            cross join lateral unnest(rp.accessibility_needs) as need
            where rp.building_id = b.id and rp.opted_in_to_planning
              and not (a.accessibility @> array[need]))) as verified_venues,
      (select count(*)::int from facilities f
        where f.building_id = b.id and f.active and f.permission_confirmed
          and f.open_hours is not null and cardinality(f.rules) = 0
          and (f.capacity is null or f.capacity >= s.min_group_size)
          and not exists (select 1 from resident_profiles rp
            cross join lateral unnest(rp.accessibility_needs) as need
            where rp.building_id = b.id and rp.opted_in_to_planning
              and not (f.accessibility @> array[need]))) as approved_facilities
      from buildings b
      join pilot_areas pa on pa.id = b.pilot_area_id
      left join building_settings s on s.building_id = b.id
      where b.id = $1`,
      [buildingId],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Building was not found");

    const minimum = Number(row.min_group_size ?? 4);
    const eligibleAdults = Number(row.opted_in_adults);
    const interestCohort = Number(row.largest_interest_cohort);
    const availabilityCohort = Number(row.largest_available_day_cohort);
    const placeCount =
      Number(row.verified_venues) + Number(row.approved_facilities);
    const safeCount = (count: number) => (count < 3 ? "<3" : String(count));
    const checks: PilotCheck[] = [
      {
        label: "Active building",
        ready: row.active === true && row.min_group_size !== null,
        detail:
          row.active === true && row.min_group_size !== null
            ? "active with settings"
            : "inactive or missing settings",
      },
      {
        label: "Pilot boundary",
        ready: row.boundary_valid === true && row.building_inside === true,
        detail: `${row.area_name} (${row.nta_code}); valid boundary and building point inside: ${row.boundary_valid === true && row.building_inside === true ? "yes" : "no"}`,
      },
      {
        label: "Opted-in adult cohort",
        ready: eligibleAdults >= minimum,
        detail: `${safeCount(eligibleAdults)} eligible; ${minimum} required`,
      },
      {
        label: "Shared interest cohort",
        ready: interestCohort >= minimum,
        detail: `largest shared interest group has ${safeCount(interestCohort)}; ${minimum} required`,
      },
      {
        label: "Shared availability",
        ready: availabilityCohort >= minimum,
        detail: `largest available weekday group has ${safeCount(availabilityCohort)}; ${minimum} required`,
      },
      {
        label: "Planner-eligible places",
        ready: placeCount > 0,
        detail: `${placeCount} verified public venue or approved facility in range`,
      },
    ];
    await audit(
      client,
      buildingId,
      "operator.pilot_preflight_run",
      "building",
      buildingId,
      {
        totalChecks: checks.length,
        readyChecks: checks.filter((check) => check.ready).length,
        blockedChecks: checks.filter((check) => !check.ready).length,
      },
    );
    await client.query("commit");
    printPilotChecks(checks, row.agent_enabled === true);
    if (checks.some((check) => !check.ready)) process.exitCode = 1;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function audit(
  client: import("pg").PoolClient,
  buildingId: string | null,
  action: string,
  subjectType: string,
  subjectId: string | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await client.query(
    "insert into audit_log (id, building_id, actor_type, action, subject_type, subject_id, metadata) values ($1, $2, 'operator', $3, $4, $5, $6::jsonb)",
    [
      v7(),
      buildingId,
      action,
      subjectType,
      subjectId,
      JSON.stringify(metadata),
    ],
  );
}

async function createBuilding(): Promise<void> {
  const ntaCode = required(0, "NTA code");
  const name = required(1, "building display name");
  const latitude = numberArg(2, "latitude");
  const longitude = numberArg(3, "longitude");
  const timezone = args[4] ?? "America/New_York";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    throw new Error("Building timezone must be a valid IANA timezone");
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error("Building coordinates are outside the valid range");
  }
  const client = await pool.connect();
  const inviteCode = randomBytes(24).toString("base64url").toUpperCase();
  const buildingId = v7();
  try {
    await client.query("begin");
    const area = await client.query(
      "select id, ST_Covers(ST_SetSRID(ST_GeomFromGeoJSON(boundary_geojson::text), 4326), ST_SetSRID(ST_MakePoint($2, $3), 4326)) as contains_building from pilot_areas where nta_code = $1 and boundary_geojson is not null",
      [ntaCode, longitude, latitude],
    );
    if (!area.rows[0]) {
      throw new Error(
        "Pilot area boundary is required; load it with area:boundary first",
      );
    }
    if (!area.rows[0].contains_building) {
      throw new Error(
        "Building coordinates must be inside the loaded pilot boundary",
      );
    }
    await client.query(
      "insert into buildings (id, pilot_area_id, name, timezone, latitude, longitude) values ($1, $2, $3, $4, $5, $6)",
      [buildingId, area.rows[0].id, name, timezone, latitude, longitude],
    );
    await client.query(
      "insert into building_settings (building_id) values ($1)",
      [buildingId],
    );
    await client.query(
      "insert into invite_codes (id, building_id, code_hash, max_uses) values ($1, $2, $3, 100)",
      [v7(), buildingId, createHash("sha256").update(inviteCode).digest("hex")],
    );
    await audit(
      client,
      buildingId,
      "operator.building_created",
      "building",
      buildingId,
    );
    await client.query("commit");
    console.info("Building created: " + buildingId);
    console.info("Invite code (copy once): " + inviteCode);
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function updateAreaBoundary(): Promise<void> {
  const ntaCode = required(0, "NTA code");
  const geoJsonText = required(1, "GeoJSON geometry");
  const geometry = JSON.parse(geoJsonText) as unknown;
  if (
    typeof geometry !== "object" ||
    geometry === null ||
    Array.isArray(geometry)
  ) {
    throw new Error(
      "Provide one GeoJSON Polygon or MultiPolygon geometry object",
    );
  }
  const geo = geometry as { type?: unknown; coordinates?: unknown };
  if (!["Polygon", "MultiPolygon"].includes(String(geo.type))) {
    throw new Error("Boundary must be a GeoJSON Polygon or MultiPolygon");
  }
  const client = await pool.connect();
  try {
    await client.query("begin");
    const validation = await client.query(
      "select ST_IsValid(shape) as valid, ST_XMin(Box3D(shape)) >= -180 and ST_XMax(Box3D(shape)) <= 180 and ST_YMin(Box3D(shape)) >= -90 and ST_YMax(Box3D(shape)) <= 90 as in_range from (select ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) as shape) boundary",
      [JSON.stringify(geometry)],
    );
    if (!validation.rows[0]?.valid || !validation.rows[0]?.in_range) {
      throw new Error(
        "Boundary must be a valid Polygon or MultiPolygon in longitude/latitude coordinates",
      );
    }
    const result = await client.query(
      "update pilot_areas set boundary_geojson = $2::jsonb where nta_code = $1 returning id",
      [ntaCode, JSON.stringify(geometry)],
    );
    if (!result.rows[0]) throw new Error("Pilot area was not found");
    await audit(
      client,
      null,
      "operator.pilot_boundary_updated",
      "pilot_area",
      String(result.rows[0].id),
      {
        ntaCode,
        geometryType: geo.type,
      },
    );
    await client.query("commit");
    console.info(
      "Pilot boundary updated. Venue recommendations will be limited to this public boundary.",
    );
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function addAmenityCandidate(): Promise<void> {
  const buildingId = required(0, "building UUID");
  const source = required(1, "data source");
  const sourceId = required(2, "source record ID");
  const name = required(3, "public venue name");
  const category = required(4, "venue category");
  const neighborhood = required(5, "neighborhood");
  const latitude = numberArg(6, "latitude");
  const longitude = numberArg(7, "longitude");
  const hoursInput = JSON.parse(required(8, "weekly hours JSON")) as unknown;
  const hoursResult = openHoursSchema.safeParse(hoursInput);
  if (!hoursResult.success) {
    throw new Error(
      "Weekly hours must use lowercase weekdays with valid open/close times",
    );
  }
  const hours = hoursResult.data;
  const capacity = Number(args[9] ?? 0) || null;
  const accessibility = csv(args[10]);
  const restrictions = csv(args[11]);
  const costCents = Number(args[12] ?? 0);
  const publicAccess = args[13] === "true";
  const address = required(14, "verified public venue address");
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error("Venue coordinates are outside the valid range");
  }
  if (!Number.isInteger(costCents) || costCents < 0) {
    throw new Error("Cost must be a non-negative integer in cents");
  }
  const amenityId = v7();
  const client = await pool.connect();
  try {
    await client.query("begin");
    const insideBoundary = await client.query(
      "select ST_Covers(ST_SetSRID(ST_GeomFromGeoJSON(pa.boundary_geojson::text), 4326), ST_SetSRID(ST_MakePoint($2, $3), 4326)) as inside from buildings b join pilot_areas pa on pa.id = b.pilot_area_id where b.id = $1 and pa.boundary_geojson is not null",
      [buildingId, longitude, latitude],
    );
    if (!insideBoundary.rows[0]?.inside) {
      throw new Error(
        "Venue coordinates must be inside the building’s loaded pilot boundary",
      );
    }
    await client.query(
      "insert into amenities (id, building_id, source, source_id, name, category, neighborhood, latitude, longitude, public_access, open_hours, capacity, cost_cents, accessibility, restrictions, address, verification_status) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16, 'unverified')",
      [
        amenityId,
        buildingId,
        source,
        sourceId,
        name,
        category,
        neighborhood,
        latitude,
        longitude,
        publicAccess,
        JSON.stringify(hours),
        capacity,
        costCents,
        accessibility,
        restrictions,
        address,
      ],
    );
    await audit(
      client,
      buildingId,
      "operator.amenity_candidate_added",
      "amenity",
      amenityId,
      {
        source,
      },
    );
    await client.query("commit");
    console.info("Unverified venue candidate added: " + amenityId);
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function verifyAmenity(): Promise<void> {
  const amenityId = required(0, "amenity UUID");
  const verifiedBy = required(1, "operator label");
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query(
      "update amenities set verification_status = 'verified', verified_by = $2, verified_at = now(), last_checked_at = now(), expires_at = now() + interval '30 days' where id = $1 and public_access = true and length(trim(address)) > 0 and open_hours is not null and cost_cents = 0 and cardinality(restrictions) = 0 returning building_id",
      [amenityId, verifiedBy],
    );
    if (!result.rows[0]) {
      throw new Error(
        "Venue needs a public address, free access, no restrictions, and checked opening hours before verification",
      );
    }
    await audit(
      client,
      String(result.rows[0].building_id),
      "operator.amenity_verified",
      "amenity",
      amenityId,
      { expiresInDays: 30 },
    );
    await client.query("commit");
    console.info("Venue is verified for 30 days.");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function addFacility(): Promise<void> {
  const buildingId = required(0, "building UUID");
  const name = required(1, "facility name");
  const capacity = numberArg(2, "capacity");
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new Error("Facility capacity must be a positive whole number");
  }
  const hoursInput = JSON.parse(required(3, "weekly hours JSON")) as unknown;
  const hoursResult = openHoursSchema.safeParse(hoursInput);
  if (!hoursResult.success) {
    throw new Error(
      "Weekly hours must use lowercase weekdays with valid open/close times",
    );
  }
  const permissionConfirmed = required(
    4,
    "permission confirmation",
  ).toLowerCase();
  if (!["true", "false"].includes(permissionConfirmed)) {
    throw new Error("Permission confirmation must be true or false");
  }
  const accessibility = csv(args[5]);
  const rules = csv(args[6]);
  const id = v7();
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      "insert into facilities (id, building_id, name, capacity, open_hours, permission_confirmed, accessibility, rules) values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)",
      [
        id,
        buildingId,
        name,
        capacity,
        JSON.stringify(hoursResult.data),
        permissionConfirmed === "true",
        accessibility,
        rules,
      ],
    );
    await audit(client, buildingId, "operator.facility_added", "facility", id);
    await client.query("commit");
    console.info("Building facility recorded: " + id);
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function setAgentEnabled(enabled: boolean): Promise<void> {
  const buildingId = required(0, "building UUID");
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query(
      "update building_settings set agent_enabled = $2 where building_id = $1 returning building_id",
      [buildingId, enabled],
    );
    if (!result.rows[0]) throw new Error("Building settings were not found");
    await audit(
      client,
      buildingId,
      enabled ? "operator.agent_enabled" : "operator.agent_paused",
      "building",
      buildingId,
    );
    await client.query("commit");
    console.info(
      enabled
        ? "Agent enabled for this building."
        : "Agent paused for this building.",
    );
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function cancelEvent(): Promise<void> {
  const eventId = required(0, "event UUID");
  const reason = required(1, "cancellation reason").slice(0, 160);
  const client = await pool.connect();
  try {
    await client.query("begin");
    const updated = await client.query(
      "update events set status = 'cancelled', cancelled_at = now(), cancellation_reason = $2, updated_at = now() where id = $1 and status = 'published' returning building_id",
      [eventId, reason],
    );
    if (!updated.rows[0]) throw new Error("Published gathering was not found");
    const buildingId = String(updated.rows[0].building_id);
    await client.query(
      "insert into notifications (id, building_id, user_id, event_id, type, title, body, dedupe_key) select gen_random_uuid(), r.building_id, r.user_id, r.event_id, 'cancellation', 'Gathering cancelled', 'This gathering has been cancelled. Open Borough Buddy for details.', 'cancelled:' || r.event_id::text || ':' || r.user_id::text from event_rsvps r where r.building_id = $1 and r.event_id = $2 and r.status in ('going', 'waitlisted') on conflict (dedupe_key) do nothing",
      [buildingId, eventId],
    );
    await audit(
      client,
      buildingId,
      "operator.event_cancelled",
      "event",
      eventId,
      {
        reasonCode: "operator_cancelled",
      },
    );
    await client.query("commit");
    console.info("Gathering cancelled and participants notified.");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function listResidentReports(): Promise<void> {
  const buildingId = z.string().uuid().parse(required(0, "building UUID"));
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query(
      "select id, event_id, reporter_user_id, target_user_id, category, details, created_at from resident_reports where building_id = $1 order by created_at desc limit 100",
      [buildingId],
    );
    await audit(
      client,
      buildingId,
      "operator.resident_reports_listed",
      "building",
      buildingId,
      {
        reportCount: result.rows.length,
      },
    );
    await client.query("commit");
    console.info(JSON.stringify(result.rows, null, 2));
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

try {
  switch (command) {
    case "building:create":
      await createBuilding();
      break;
    case "area:boundary":
      await updateAreaBoundary();
      break;
    case "amenity:candidate":
      await addAmenityCandidate();
      break;
    case "amenity:verify":
      await verifyAmenity();
      break;
    case "facility:add":
      await addFacility();
      break;
    case "agent:enable":
      await setAgentEnabled(true);
      break;
    case "agent:pause":
      await setAgentEnabled(false);
      break;
    case "event:cancel":
      await cancelEvent();
      break;
    case "reports:list":
      await listResidentReports();
      break;
    case "pilot:status":
      await pilotStatus();
      break;
    default:
      throw new Error(
        "Commands: area:boundary | building:create | amenity:candidate | amenity:verify | facility:add | pilot:status | agent:enable | agent:pause | event:cancel | reports:list",
      );
  }
} finally {
  await pool.end();
}
