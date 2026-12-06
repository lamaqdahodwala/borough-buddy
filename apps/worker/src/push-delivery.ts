export async function deliverPendingPushes(
  client: import("pg").PoolClient,
  buildingId: string,
  timezone: string,
  { now = new Date(), send = fetch } = {},
): Promise<void> {
  const localHour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .find((part) => part.type === "hour")?.value ?? "0",
  );
  const quietHours = localHour >= 21 || localHour < 8;
  const pending = await client.query(
    "select id, user_id, type, title, body, event_id from notifications where building_id = $1 and sent_at is null and push_skipped_at is null and (not $2::boolean or type = 'cancellation') order by (type = 'cancellation') desc, created_at, id limit 100",
    [buildingId, quietHours],
  );
  for (const notification of pending.rows) {
    const userId = String(notification.user_id);
    if (notification.type !== "cancellation") {
      const weekly = await client.query(
        "select count(*)::int as count from notifications where building_id = $1 and user_id = $2 and sent_at >= now() - interval '7 days' and type <> 'cancellation'",
        [buildingId, userId],
      );
      if (Number(weekly.rows[0]?.count ?? 0) >= 3) {
        await client.query(
          "update notifications set push_skipped_at = now() where id = $1",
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
        "update notifications set push_skipped_at = now() where id = $1",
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
    let tickets: Array<{ status?: string; details?: { error?: string } }>;
    try {
      const response = await send("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        signal: AbortSignal.timeout(5_000),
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
      tickets = Array.isArray(body.data) ? body.data : [];
    } catch {
      // Retry transient provider or response errors on a later lifecycle pass.
      continue;
    }
    for (let index = 0; index < tickets.length; index += 1) {
      if (tickets[index]?.details?.error === "DeviceNotRegistered") {
        await client.query(
          "update push_tokens set active = false, updated_at = now() where building_id = $1 and token = $2",
          [buildingId, tokens.rows[index]?.token],
        );
      }
    }
    if (tickets.some((ticket) => ticket.status === "ok")) {
      await client.query(
        "update notifications set sent_at = now() where id = $1",
        [notification.id],
      );
    } else if (
      tickets.length === tokens.rows.length &&
      tickets.every((ticket) => ticket.details?.error === "DeviceNotRegistered")
    ) {
      await client.query(
        "update notifications set push_skipped_at = now() where id = $1",
        [notification.id],
      );
    }
  }
}
