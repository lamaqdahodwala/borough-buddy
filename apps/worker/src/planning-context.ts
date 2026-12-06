import {
  accessibilityNeedSchema,
  interestSchema,
  type ResidentContext,
} from "@boroughbuddy/shared";
import { z } from "zod";

const count = z.number().int().nonnegative();
const privateCount = count.min(3);
const timezone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
});
const hours = z.object({
  open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const place = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(["facility", "amenity"]),
  distanceMeters: count,
  neighborhood: z.string(),
  verified: z.literal(true),
  publicAccess: z.literal(true),
  openHours: z.record(z.string(), hours).nullable(),
  permissionConfirmed: z.boolean(),
  capacity: count.positive().nullable(),
  costCents: count,
  accessibility: z.array(z.string()),
  restrictions: z.array(z.string()),
});
const contextSchema = z.object({
  buildingId: z.uuid(),
  timezone,
  eligibleResidentCount: count,
  interestCounts: z.partialRecord(interestSchema, privateCount),
  availabilityCounts: z.record(z.string().regex(/^[0-6]$/), privateCount),
  accessibilityCounts: z.partialRecord(accessibilityNeedSchema, privateCount),
  groupSizePreference: count,
  verifiedPlaces: z.array(place),
  recentCategoryCounts: z.record(z.string(), count),
  repeatInterests: z.array(interestSchema),
  activeEventCount: count,
  minimumGroupSize: count.min(4),
  maximumGroupSize: count.min(4).max(20),
  maximumActiveEvents: count.positive(),
  radiusMeters: count.positive(),
});

export function parsePlanningContext(
  value: unknown,
  buildingId: string,
): ResidentContext | null {
  const parsed = contextSchema.safeParse(value);
  if (!parsed.success || parsed.data.buildingId !== buildingId) return null;
  const { verifiedPlaces, accessibilityCounts, ...context } = parsed.data;
  return {
    ...context,
    interestCounts: new Map(
      interestSchema.options.flatMap((interest) => {
        const value = context.interestCounts[interest];
        return value === undefined ? [] : [[interest, value]];
      }),
    ),
    availabilityCounts: new Map(
      Object.entries(context.availabilityCounts).map(([day, n]) => [
        Number(day),
        n,
      ]),
    ),
    accessibilityNeeds: new Map(Object.entries(accessibilityCounts)),
    recentCategoryCounts: new Map(Object.entries(context.recentCategoryCounts)),
    facilities: verifiedPlaces.filter((item) => item.kind === "facility"),
    amenities: verifiedPlaces.filter((item) => item.kind === "amenity"),
  };
}

export function weekKey(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const part = (type: "year" | "month" | "day") =>
    Number(parts.find((item) => item.type === type)?.value);
  const value = new Date(
    Date.UTC(part("year"), part("month") - 1, part("day")),
  );
  const day = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(value.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((value.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return value.getUTCFullYear() + "-W" + String(week).padStart(2, "0");
}
