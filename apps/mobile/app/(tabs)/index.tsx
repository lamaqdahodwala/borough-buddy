import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, CalendarDays, MapPin, Sparkles } from "lucide-react-native";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ApiError, api } from "../../src/api.js";
import {
  Body,
  Button,
  Eyebrow,
  EventCard,
  InlineNotice,
  Screen,
  Title,
} from "../../src/components.js";
import { colors } from "../../src/theme.js";

export default function GatheringsScreen() {
  const router = useRouter();
  const me = useQuery({ queryKey: ["me"], queryFn: api.getMe });
  const buildingId = me.data?.building.id;
  const events = useQuery({
    queryKey: ["events", buildingId, "upcoming"],
    queryFn: () => api.getEvents(buildingId as string),
    enabled: Boolean(buildingId),
  });
  const pastEvents = useQuery({
    queryKey: ["events", buildingId, "past"],
    queryFn: () => api.getPastEvents(buildingId as string),
    enabled: Boolean(buildingId),
  });

  if (
    me.isPending ||
    (buildingId && (events.isPending || pastEvents.isPending))
  ) {
    return (
      <Screen scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.green} size="large" />
          <Text style={styles.loadingText}>
            Finding what’s happening nearby…
          </Text>
        </View>
      </Screen>
    );
  }

  if (me.isError && me.error instanceof ApiError && me.error.status === 403) {
    return (
      <Screen>
        <Eyebrow>Your block, together</Eyebrow>
        <Title>Join your building first.</Title>
        <Body>Use the invite code shared by your apartment community.</Body>
        <Button onPress={() => router.replace("/onboarding")}>
          Enter invite code
        </Button>
      </Screen>
    );
  }

  if (me.isError || events.isError || pastEvents.isError) {
    return (
      <Screen>
        <Eyebrow>Gatherings</Eyebrow>
        <Title>We hit a little snag.</Title>
        <Body>
          We couldn’t load your neighborhood. Check your connection and try
          again.
        </Body>
        <Button
          onPress={() =>
            void Promise.all([
              me.refetch(),
              events.refetch(),
              pastEvents.refetch(),
            ])
          }
        >
          Try again
        </Button>
      </Screen>
    );
  }

  const firstName = me.data.resident.firstName?.split(" ")[0] ?? "neighbor";
  const eventCount = events.data?.length ?? 0;
  return (
    <Screen>
      <View style={styles.topline}>
        <View>
          <Eyebrow>{me.data.building.neighborhood} · your building</Eyebrow>
          <Title style={styles.greeting}>Hi {firstName}.</Title>
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open updates"
            onPress={() => router.push("/(tabs)/notifications")}
            style={styles.updatesButton}
          >
            <Bell color={colors.green} size={19} />
          </Pressable>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {firstName.charAt(0).toUpperCase()}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.introCard}>
        <View style={styles.introIcon}>
          <Sparkles color={colors.green} size={19} />
        </View>
        <View style={styles.introCopy}>
          <Text style={styles.introTitle}>
            Good plans happen close to home.
          </Text>
          <Text style={styles.introBody}>
            Small, free gatherings with people who live nearby.
          </Text>
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionTitle}>Coming up</Text>
          <Text style={styles.sectionSub}>
            {eventCount
              ? `${eventCount} gathering${eventCount === 1 ? "" : "s"} to explore`
              : "New plans show up here"}
          </Text>
        </View>
        <View style={styles.countPill}>
          <CalendarDays color={colors.green} size={14} />
          <Text style={styles.countText}>{eventCount}</Text>
        </View>
      </View>

      {events.data?.map((event) => (
        <EventCard
          key={event.id}
          event={event}
          onPress={() =>
            router.push({ pathname: "/events/[id]", params: { id: event.id } })
          }
        />
      ))}

      {(pastEvents.data?.length ?? 0) > 0 && (
        <View style={styles.pastSection}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Recently</Text>
              <Text style={styles.sectionSub}>
                Gatherings from your neighborhood
              </Text>
            </View>
          </View>
          {pastEvents.data?.slice(0, 6).map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onPress={() =>
                router.push({
                  pathname: "/events/[id]",
                  params: { id: event.id },
                })
              }
            />
          ))}
        </View>
      )}

      {eventCount === 0 && (
        <View style={styles.emptyCard}>
          <View style={styles.emptyArt}>
            <View style={styles.emptyDot}>
              <MapPin color={colors.green} size={19} />
            </View>
            <View style={styles.emptyLine} />
            <View style={[styles.emptyDot, styles.emptyDotSmall]}>
              <Sparkles color={colors.coral} size={15} />
            </View>
          </View>
          <Text style={styles.emptyTitle}>
            A little neighborhood magic, soon.
          </Text>
          <Text style={styles.emptyBody}>
            Your building’s coordinator is looking for a time and place that
            works for enough neighbors. We’ll let you know when a gathering is
            ready.
          </Text>
          <Pressable
            onPress={() => router.push("/(tabs)/profile")}
            style={styles.preferenceLink}
          >
            <Text style={styles.preferenceLinkText}>
              Update what you’re into
            </Text>
          </Pressable>
        </View>
      )}

      <InlineNotice>
        Every meetup is free and uses a public or approved community space.
      </InlineNotice>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: colors.muted, fontSize: 13 },
  topline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
  },
  greeting: { fontSize: 36, marginTop: 6 },
  actions: { flexDirection: "row", alignItems: "center", gap: 9 },
  updatesButton: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mint,
  },
  avatarText: { color: colors.greenDark, fontWeight: "800", fontSize: 18 },
  introCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.mintSoft,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: "#DCECE3",
  },
  introIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  introCopy: { flex: 1, gap: 4 },
  introTitle: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  introBody: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 3,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  sectionSub: { color: colors.muted, fontSize: 12, marginTop: 3 },
  countPill: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 15,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  countText: { color: colors.green, fontSize: 12, fontWeight: "700" },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    alignItems: "center",
    gap: 10,
  },
  pastSection: { gap: 12, marginTop: 4 },
  emptyArt: {
    height: 94,
    width: 160,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  emptyDot: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#DCECE3",
  },
  emptyDotSmall: {
    width: 36,
    height: 36,
    borderRadius: 14,
    backgroundColor: colors.coralSoft,
    borderColor: "#FFE1D7",
  },
  emptyLine: { width: 35, height: 2, backgroundColor: "#C7DDD1" },
  emptyTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  emptyBody: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  preferenceLink: { padding: 8 },
  preferenceLinkText: { color: colors.green, fontSize: 13, fontWeight: "700" },
});
