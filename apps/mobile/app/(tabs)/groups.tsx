import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Users } from "lucide-react-native";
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

function eventDate(event: EventSummary) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: event.timezone,
  }).format(new Date(event.startsAt));
}

export default function GroupsScreen() {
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
        <Eyebrow>Groups</Eyebrow>
        <Title>Your neighborhood groups</Title>
        <Body>We could not load your gatherings.</Body>
        <InlineNotice error>Check your connection and try again.</InlineNotice>
      </Screen>
    );
  }

  const gatherings = [...(upcoming.data ?? []), ...(past.data ?? [])]
    .filter(
      (event) =>
        event.myRsvp === "going" &&
        ["published", "completed"].includes(event.status),
    )
    .sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
    );

  return (
    <Screen>
      <Eyebrow>Your neighborhood</Eyebrow>
      <Title>Your groups</Title>
      <Body>
        Gatherings you have joined stay together here, so it is easy to find the
        plan or reconnect with the group.
      </Body>
      {gatherings.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Users color={colors.green} size={22} />
          </View>
          <Text style={styles.emptyTitle}>Your first group is forming.</Text>
          <Text style={styles.emptyBody}>
            When you join a confirmed gathering, its group will show up here.
          </Text>
        </View>
      ) : (
        gatherings.map((event) => (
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
            <View style={styles.cardTop}>
              <View style={styles.icon}>
                <Users color={colors.green} size={18} />
              </View>
              <Text
                style={[
                  styles.status,
                  event.status === "completed" && styles.pastStatus,
                ]}
              >
                {event.status === "completed"
                  ? "PAST GATHERING"
                  : "MEETING SOON"}
              </Text>
            </View>
            <Text style={styles.cardTitle}>{event.title}</Text>
            <Text style={styles.category}>
              {event.category.replaceAll("-", " ")}
            </Text>
            <View style={styles.meta}>
              <CalendarDays color={colors.muted} size={15} />
              <Text style={styles.metaText}>{eventDate(event)}</Text>
            </View>
            <View style={styles.meta}>
              <Users color={colors.muted} size={15} />
              <Text style={styles.metaText}>
                {event.goingCount} neighbors in this gathering
              </Text>
            </View>
            {event.status === "completed" && (
              <Text style={styles.metaText}>
                Open the gathering for private follow-up.
              </Text>
            )}
          </Pressable>
        ))
      )}
      <InlineNotice>
        Your group sees public gathering details and messages shared in its
        confirmed event chat.
      </InlineNotice>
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
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 17,
    gap: 9,
  },
  pressed: { opacity: 0.86 },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  status: {
    color: colors.green,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  pastStatus: { color: colors.muted },
  cardTitle: { color: colors.ink, fontSize: 17, fontWeight: "800" },
  category: {
    color: colors.green,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  meta: { flexDirection: "row", alignItems: "center", gap: 7 },
  metaText: { color: colors.muted, fontSize: 12 },
});
