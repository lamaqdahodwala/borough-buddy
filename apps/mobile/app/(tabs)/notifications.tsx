import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CalendarCheck2,
  CircleCheck,
  Clock3,
  HeartHandshake,
  XCircle,
} from "lucide-react-native";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { NotificationItem } from "@boroughbuddy/shared";
import { ApiError, api } from "../../src/api.js";
import {
  Body,
  Button,
  Eyebrow,
  InlineNotice,
  Screen,
  Title,
} from "../../src/components.js";
import { colors } from "../../src/theme.js";

function notificationIcon(type: NotificationItem["type"]) {
  if (
    type === "published" ||
    type === "invitation" ||
    type === "recurring" ||
    type === "message"
  )
    return CalendarCheck2;
  if (type === "reminder") return Clock3;
  if (type === "waitlist") return HeartHandshake;
  if (type === "cancellation") return XCircle;
  return CircleCheck;
}

function timeAgo(value: string): string {
  const minutes = Math.max(
    1,
    Math.floor((Date.now() - new Date(value).getTime()) / 60_000),
  );
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

export default function NotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: api.getNotifications,
  });
  const markRead = useMutation({
    mutationFn: api.markNotificationRead,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  if (notifications.isPending) {
    return (
      <Screen scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.green} size="large" />
        </View>
      </Screen>
    );
  }
  if (
    notifications.isError &&
    notifications.error instanceof ApiError &&
    notifications.error.status === 403
  ) {
    return (
      <Screen>
        <Eyebrow>Updates</Eyebrow>
        <Title>Join your building to get updates.</Title>
        <Button onPress={() => router.replace("/onboarding")}>
          Enter invite code
        </Button>
      </Screen>
    );
  }
  if (notifications.isError) {
    return (
      <Screen>
        <Eyebrow>Updates</Eyebrow>
        <Title>We couldn’t load your updates.</Title>
        <Body>Check your connection and try again.</Body>
        <Button onPress={() => void notifications.refetch()}>Try again</Button>
      </Screen>
    );
  }

  const open = async (item: NotificationItem) => {
    try {
      if (!item.readAt) await markRead.mutateAsync(item.id);
      if (item.eventId)
        router.push({ pathname: "/events/[id]", params: { id: item.eventId } });
    } catch {
      // The read error is shown below the notification list.
    }
  };

  return (
    <Screen>
      <View style={styles.headingRow}>
        <View>
          <Eyebrow>Your neighborhood</Eyebrow>
          <Title style={styles.title}>Updates</Title>
        </View>
        <View style={styles.bell}>
          <Bell color={colors.green} size={20} />
        </View>
      </View>
      <Body>Meetup plans, RSVP changes, and reminders live here.</Body>
      {notifications.data.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Bell color={colors.green} size={23} />
          </View>
          <Text style={styles.emptyTitle}>You’re all caught up.</Text>
          <Text style={styles.emptyBody}>
            We’ll let you know when there’s news about a gathering.
          </Text>
        </View>
      ) : (
        notifications.data.map((item) => {
          const Icon = notificationIcon(item.type);
          return (
            <Pressable
              key={item.id}
              onPress={() => void open(item)}
              style={({ pressed }) => [
                styles.card,
                !item.readAt && styles.unreadCard,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.iconWrap,
                  item.type === "cancellation" && styles.cancelIcon,
                ]}
              >
                <Icon
                  color={
                    item.type === "cancellation" ? colors.danger : colors.green
                  }
                  size={19}
                />
              </View>
              <View style={styles.copy}>
                <View style={styles.titleLine}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  {!item.readAt && <View style={styles.unreadDot} />}
                </View>
                <Text style={styles.bodyText}>{item.body}</Text>
                <Text style={styles.timeText}>{timeAgo(item.createdAt)}</Text>
              </View>
            </Pressable>
          );
        })
      )}
      {markRead.isError && (
        <InlineNotice error>
          That update couldn’t be marked as read.
        </InlineNotice>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
  },
  title: { marginTop: 6 },
  bell: {
    width: 46,
    height: 46,
    borderRadius: 17,
    backgroundColor: colors.mint,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    padding: 26,
    gap: 9,
    marginTop: 10,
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
    gap: 13,
    padding: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
  },
  unreadCard: { borderColor: "#BBD9CA", backgroundColor: "#FCFEFC" },
  pressed: { opacity: 0.85 },
  iconWrap: {
    width: 39,
    height: 39,
    borderRadius: 14,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelIcon: { backgroundColor: colors.coralSoft },
  copy: { flex: 1, gap: 5 },
  titleLine: { flexDirection: "row", alignItems: "center", gap: 7 },
  cardTitle: { color: colors.ink, fontSize: 14, fontWeight: "700", flex: 1 },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.coral,
  },
  bodyText: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  timeText: { color: "#83918B", fontSize: 10, fontWeight: "600", marginTop: 2 },
});
