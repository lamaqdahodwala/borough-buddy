export function shapeEvent(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    startsAt: new Date(row.starts_at as string).toISOString(),
    endsAt: new Date(row.ends_at as string).toISOString(),
    timezone: row.timezone,
    status: row.status,
    capacity: row.capacity,
    minParticipants: row.min_participants,
    goingCount: row.going_count,
    myRsvp: row.my_rsvp ?? null,
    myInvitation: row.my_invitation ?? null,
    feedbackSubmitted: row.feedback_submitted,
    venue:
      row.status === "draft"
        ? {
            name: "Shared after confirmation",
            address: "",
            neighborhood: "",
            kind: "amenity",
            accessibility: [],
          }
        : {
            name: row.venue_name,
            address: row.venue_address,
            neighborhood: row.neighborhood,
            kind: row.venue_kind,
            accessibility: row.accessibility,
          },
  };
}
