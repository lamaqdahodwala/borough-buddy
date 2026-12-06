import { useRouter } from "expo-router";
import { useQueries, useQuery } from "@tanstack/react-query";
import { MessageCircle, Users } from "lucide-react-native";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { EventSummary } from "@boroughbuddy/shared";
import { api } from "../../src/api.js";
import {
  Body,
  Eyebrow,
  InlineNotice,
  Screen,
  Title,
} from "../../src/components.js";
import { colors } from "../../src/theme.js";

function dateLabel(event: EventSummary) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: event.timezone,
  }).format(new Date(event.startsAt));
}

export default function MessagesScreen() {
  const router = useRouter();
  const me = useQuery({ queryKey: ["me"], queryFn: api.getMe });
  const buildingId = me.data?.building.id;
  const upcoming = useQuery({
    queryKey: ["events", buildingId, "upcoming"],
    queryFn: () => api.getEvents(buildingId as string),
    enabled: Boolean(buildingId),
  });
  const past = useQuery({
    queryKey: ["events", buildingId, "past"],
    queryFn: () => api.getPastEvents(buildingId as string),
    enabled: Boolean(buildingId),
  });
  const conversations = [...(upcoming.data ?? []), ...(past.data ?? [])]
    .filter(
      (event) =>
        event.myRsvp === "going" &&
        ["published", "completed"].includes(event.status),
    )
    .sort(
      (a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
    );
  const previews = useQueries({
    queries: conversations.map((event) => ({
      queryKey: ["event-messages", event.id],
      queryFn: () => api.getEventMessages(event.id),
      refetchInterval: 10_000,
    })),
  });

  if (me.isPending || (buildingId && (upcoming.isPending || past.isPending))) {
    return (
      <Screen scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.green} size="large" />
        </View>
      </Screen>
    );
  }
  if (me.isError || upcoming.isError || past.isError) {
    return (
      <Screen>
        <Eyebrow>Messages</Eyebrow>
        <Title>Your meetup conversations</Title>
        <Body>We could not load your conversations.</Body>
        <InlineNotice error>Check your connection and try again.</InlineNotice>
      </Screen>
    );
  }

  return (
    <Screen>
      <Eyebrow>Your neighborhood</Eyebrow>
      <Title>Messages</Title>
      <Body>
        Chat with people in confirmed gatherings. Each conversation stays
        private to its event group.
      </Body>
      {conversations.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <MessageCircle color={colors.green} size={22} />
          </View>
          <Text style={styles.emptyTitle}>
            Your group chat will start here.
          </Text>
          <Text style={styles.emptyBody}>
            After enough neighbors accept a gathering and you join, its
            conversation will appear here.
          </Text>
        </View>
      ) : (
        conversations.map((event, index) => {
          const query = previews[index];
          const latest = query?.data?.at(-1);
          const preview = query?.isPending
            ? "Loading conversation..."
            : query?.isError
              ? "Conversation unavailable"
              : latest
                ? (latest.isMine ? "You: " : latest.senderName + ": ") +
                  latest.body
                : "Start the conversation with your group";
          return (
            <Pressable
              key={event.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/events/[id]",
                  params: { id: event.id },
                })
              }
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <View style={styles.avatar}>
                <Users color={colors.green} size={18} />
              </View>
              <View style={styles.copy}>
                <View style={styles.titleLine}>
                  <Text numberOfLines={1} style={styles.cardTitle}>
                    {event.title}
                  </Text>
                  <Text style={styles.date}>{dateLabel(event)}</Text>
                </View>
                <Text numberOfLines={2} style={styles.preview}>
                  {preview}
                </Text>
                <Text style={styles.location}>
                  {event.venue.name} · {event.venue.neighborhood}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
      {previews.some((item) => item.isError) && (
        <InlineNotice error>
          A conversation could not be refreshed. Open it to try again.
        </InlineNotice>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    padding: 26,
    gap: 9,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 19,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { color: colors.ink, fontWeight: "800", fontSize: 18 },
  emptyBody: {
    color: colors.muted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
  },
  pressed: { opacity: 0.86 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 15,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, gap: 5 },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitle: { color: colors.ink, fontSize: 13, fontWeight: "800", flex: 1 },
  date: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  preview: { color: colors.ink, fontSize: 12, lineHeight: 18 },
  location: { color: colors.muted, fontSize: 10 },
});
