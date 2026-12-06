import {
  type CuratedPlace,
  type EventProposal,
  type Interest,
  type ResidentContext,
} from "@boroughbuddy/shared";
import { createHash } from "node:crypto";

const activityCatalog: Record<
  Interest,
  {
    category: string;
    title: string;
    description: string;
    durationMinutes: number;
  }
> = {
  coffee: {
    category: "coffee-walk",
    title: "A relaxed neighborhood coffee walk",
    description:
      "Take an easy walk together and stop somewhere public to chat. Buying anything is optional; everyone is welcome to bring their own drink.",
    durationMinutes: 75,
  },
  walking: {
    category: "walking",
    title: "An easy neighborhood walk",
    description:
      "Meet a small group for a relaxed, beginner-friendly walk with time to talk and take breaks.",
    durationMinutes: 75,
  },
  running: {
    category: "running",
    title: "A no-pressure neighborhood run",
    description:
      "Join an easy-paced group run with a short route and a comfortable option to walk instead.",
    durationMinutes: 60,
  },
  "board-games": {
    category: "board-games",
    title: "Casual board games in the neighborhood",
    description:
      "Bring a favorite game or join a simple group game. No experience, purchase, or special equipment is required.",
    durationMinutes: 90,
  },
  books: {
    category: "books",
    title: "A short neighborhood book chat",
    description:
      "Share what you have been reading in a small, low-key group. You do not need to finish a book to join.",
    durationMinutes: 75,
  },
  cooking: {
    category: "cooking",
    title: "A recipe swap and conversation",
    description:
      "Trade easy meal ideas and get to know a few neighbors. This is a conversation only; no food purchase or preparation is expected.",
    durationMinutes: 75,
  },
  art: {
    category: "art",
    title: "A casual sketch and chat",
    description:
      "Spend a little time sketching or looking around together. Bring supplies if you have them; watching and chatting is fine too.",
    durationMinutes: 75,
  },
  music: {
    category: "music",
    title: "A neighborhood music conversation",
    description:
      "Swap favorite artists and talk about live music in a small, relaxed group. No tickets or purchases are part of this meetup.",
    durationMinutes: 75,
  },
  fitness: {
    category: "fitness",
    title: "A gentle outdoor movement break",
    description:
      "Meet for simple, low-impact movement and conversation. The activity is beginner-friendly and can be adapted to seated participation.",
    durationMinutes: 60,
  },
  food: {
    category: "food",
    title: "A neighborhood food stories meetup",
    description:
      "Share favorite recipes and food memories in a public place. The gathering is free and does not require buying food.",
    durationMinutes: 75,
  },
  gardening: {
    category: "gardening",
    title: "A community garden conversation",
    description:
      "Meet to talk about plants and neighborhood green spaces. Any gardening activity depends on the venue's posted rules.",
    durationMinutes: 75,
  },
  photography: {
    category: "photography",
    title: "A neighborhood photo walk",
    description:
      "Take a relaxed walk and notice small details around the neighborhood. Sharing photos is optional.",
    durationMinutes: 75,
  },
  movies: {
    category: "movies",
    title: "A movie recommendations meetup",
    description:
      "Swap recommendations and talk about what you have been watching. No screening or ticket purchase is part of this meetup.",
    durationMinutes: 75,
  },
  crafts: {
    category: "crafts",
    title: "A low-key craft circle",
    description:
      "Bring a simple project if you already have one, or join for conversation. The meetup does not require buying supplies.",
    durationMinutes: 75,
  },
};

const unsafeContent =
  /\b(alcohol|beer|wine|cocktail|bar crawl|dating|romantic|political|politics|religious|church service|solicit|sales pitch|weapon|harass|hate speech|sexual|violent|protest|campaign|fundraiser)\b/i;

function localParts(date: Date, timezone: string) {
  const values = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(values.map((part) => [part.type, part.value]));
}

function localDateTime(
  baseDate: Date,
  timezone: string,
  hour: number,
  minute: number,
): Date {
  const parts = localParts(baseDate, timezone);
  const targetUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    hour,
    minute,
  );
  let guess = targetUtc;
  for (let i = 0; i < 3; i += 1) {
    const current = localParts(new Date(guess), timezone);
    const representedUtc = Date.UTC(
      Number(current.year),
      Number(current.month) - 1,
      Number(current.day),
      Number(current.hour),
      Number(current.minute),
    );
    guess += targetUtc - representedUtc;
  }
  return new Date(guess);
}

function slotIsOpen(
  place: CuratedPlace,
  startsAt: Date,
  endsAt: Date,
  timezone: string,
): boolean {
  const parts = localParts(startsAt, timezone);
  const weekday = parts.weekday?.toLowerCase() ?? "";
  const hours = place.openHours?.[weekday];
  if (!hours) return false;
  const startMinute = Number(parts.hour) * 60 + Number(parts.minute);
  const endParts = localParts(endsAt, timezone);
  const endMinute = Number(endParts.hour) * 60 + Number(endParts.minute);
  const toMinute = (value: string) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
    const [hour, minute] = value.split(":").map(Number);
    return (hour ?? 0) * 60 + (minute ?? 0);
  };
  const opensAt = toMinute(hours.open);
  const closesAt = toMinute(hours.close);
  if (opensAt === null || closesAt === null) return false;
  return (
    startMinute >= opensAt && endMinute <= closesAt && endMinute > startMinute
  );
}

function chooseInterest(context: ResidentContext): Interest | null {
  const candidates = Array.from(context.interestCounts.entries())
    .filter(([, count]) => count >= context.minimumGroupSize)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"));
  const repeatInterests = new Set(context.repeatInterests);
  const repeatCandidate = candidates.find(([interest]) =>
    repeatInterests.has(interest),
  );
  if (repeatCandidate) return repeatCandidate[0];
  for (const [interest] of candidates) {
    if (
      (context.recentCategoryCounts.get(activityCatalog[interest].category) ??
        0) === 0
    ) {
      return interest;
    }
  }
  return null;
}

function choosePlace(
  context: ResidentContext,
  now: Date,
  durationMinutes: number,
): { place: CuratedPlace; startsAt: Date } | null {
  const options = [...context.amenities, ...context.facilities]
    .filter((place) =>
      [...context.accessibilityNeeds.entries()]
        .filter(([, count]) => count >= 3)
        .every(([need]) => place.accessibility.includes(need)),
    )
    .filter(
      (place) =>
        place.verified &&
        place.publicAccess &&
        place.distanceMeters <= context.radiusMeters &&
        place.costCents === 0 &&
        (place.capacity === null ||
          place.capacity >= context.minimumGroupSize) &&
        place.restrictions.length === 0,
    )
    .sort(
      (a, b) =>
        a.distanceMeters - b.distanceMeters || a.id.localeCompare(b.id, "en"),
    );
  for (const place of options) {
    for (let daysAhead = 5; daysAhead <= 28; daysAhead += 1) {
      const date = new Date(now.getTime() + daysAhead * 86_400_000);
      const day = localDayIndex(date, context.timezone);
      if (
        (context.availabilityCounts.get(day) ?? 0) < context.minimumGroupSize
      ) {
        continue;
      }
      for (const [hour, minute] of [
        [10, 0],
        [16, 30],
      ] as const) {
        const startsAt = localDateTime(date, context.timezone, hour, minute);
        const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
        const local = localParts(startsAt, context.timezone);
        const startMinute = Number(local.hour) * 60 + Number(local.minute);
        if (startMinute < 480 || startMinute >= 1320) continue;
        if (startsAt.getTime() <= now.getTime() + 5 * 86_400_000) continue;
        if (!slotIsOpen(place, startsAt, endsAt, context.timezone)) continue;
        return { place, startsAt };
      }
    }
  }
  return null;
}

export function validateProposal(
  proposal: EventProposal,
  context: ResidentContext,
  now = new Date(),
): string[] {
  const reasons: string[] = [];
  const leadMs = proposal.startsAt.getTime() - now.getTime();
  if (leadMs < 5 * 86_400_000 || leadMs > 30 * 86_400_000) {
    reasons.push("invalid_lead_time");
  }
  if (proposal.endsAt <= proposal.startsAt) reasons.push("invalid_time_range");
  if (proposal.costCents !== 0) reasons.push("not_free");
  if (proposal.capacity > 20 || proposal.capacity < proposal.minParticipants) {
    reasons.push("invalid_capacity");
  }
  if (
    proposal.minParticipants < context.minimumGroupSize ||
    proposal.expectedAttendance < proposal.minParticipants
  ) {
    reasons.push("insufficient_expected_attendance");
  }
  if (
    !proposal.place.verified ||
    !proposal.place.publicAccess ||
    !proposal.place.permissionConfirmed
  ) {
    reasons.push("venue_not_approved");
  }
  if (proposal.place.distanceMeters > context.radiusMeters) {
    reasons.push("venue_outside_radius");
  }
  for (const [need, count] of context.accessibilityNeeds) {
    if (count >= 3 && !proposal.place.accessibility.includes(need)) {
      reasons.push("venue_accessibility_mismatch");
      break;
    }
  }
  if (
    proposal.place.costCents !== 0 ||
    proposal.place.restrictions.length > 0
  ) {
    reasons.push("venue_restrictions");
  }
  if (
    unsafeContent.test(
      [proposal.title, proposal.description, proposal.category].join(" "),
    )
  ) {
    reasons.push("moderation_flag");
  }
  if (
    !slotIsOpen(
      proposal.place,
      proposal.startsAt,
      proposal.endsAt,
      context.timezone,
    )
  ) {
    reasons.push("venue_closed");
  }
  if (context.activeEventCount >= context.maximumActiveEvents) {
    reasons.push("active_event_limit");
  }
  return reasons;
}

export function planEvent(
  context: ResidentContext,
  now = new Date(),
): {
  proposal: EventProposal | null;
  reasonCodes: string[];
  inputHash: string;
} {
  const aggregate = JSON.stringify({
    buildingId: context.buildingId,
    eligibleResidentCount: context.eligibleResidentCount,
    interestCounts: Array.from(context.interestCounts.entries()).sort(),
    availabilityCounts: Array.from(context.availabilityCounts.entries()).sort(),
    recentCategoryCounts: Array.from(
      context.recentCategoryCounts.entries(),
    ).sort(),
    repeatInterests: [...context.repeatInterests].sort(),
  });
  const inputHash = createHash("sha256").update(aggregate).digest("hex");
  if (context.eligibleResidentCount < context.minimumGroupSize) {
    return {
      proposal: null,
      reasonCodes: ["not_enough_opted_in_residents"],
      inputHash,
    };
  }
  if (context.groupSizePreference < context.minimumGroupSize) {
    return {
      proposal: null,
      reasonCodes: ["group_size_preference_below_minimum"],
      inputHash,
    };
  }
  if (context.activeEventCount >= context.maximumActiveEvents) {
    return { proposal: null, reasonCodes: ["active_event_limit"], inputHash };
  }
  const interest = chooseInterest(context);
  if (!interest) {
    return {
      proposal: null,
      reasonCodes: ["no_shared_interest_cohort"],
      inputHash,
    };
  }
  const activity = activityCatalog[interest];
  const placement = choosePlace(context, now, activity.durationMinutes);
  if (!placement) {
    return {
      proposal: null,
      reasonCodes: ["no_verified_open_public_venue"],
      inputHash,
    };
  }
  const capacity = Math.min(
    6,
    context.maximumGroupSize,
    context.groupSizePreference,
    20,
    context.eligibleResidentCount,
    placement.place.capacity ?? 20,
  );
  const proposal: EventProposal = {
    title: activity.title,
    description: activity.description,
    category: activity.category,
    activityTags: [interest],
    startsAt: placement.startsAt,
    endsAt: new Date(
      placement.startsAt.getTime() + activity.durationMinutes * 60_000,
    ),
    capacity,
    minParticipants: context.minimumGroupSize,
    expectedAttendance: Math.min(context.eligibleResidentCount, capacity),
    rationale:
      "This activity matches a shared neighborhood interest, a time several opted-in residents marked as available, and a curator-verified public venue.",
    place: placement.place,
    costCents: 0,
  };
  const reasonCodes = validateProposal(proposal, context, now);
  if (reasonCodes.length > 0) {
    return { proposal: null, reasonCodes, inputHash };
  }
  return { proposal, reasonCodes: [], inputHash };
}

export function localDayIndex(date: Date, timezone: string): number {
  const weekday = localParts(date, timezone).weekday?.toLowerCase() ?? "";
  return [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ].indexOf(weekday);
}
