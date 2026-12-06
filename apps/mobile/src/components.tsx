import type { PropsWithChildren, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  type StyleProp,
  Text,
  type TextStyle,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowRight, CalendarDays, MapPin, Users } from "lucide-react-native";
import type { EventSummary } from "@boroughbuddy/shared";
import { colors, spacing } from "./theme.js";

export function Screen({
  children,
  scroll = true,
}: PropsWithChildren<{ scroll?: boolean }>) {
  return (
    <SafeAreaView style={styles.safeArea}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.screenContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={styles.screenContent}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Eyebrow({ children }: PropsWithChildren) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function Title({
  children,
  style,
}: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}

export function Body({
  children,
  style,
}: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[styles.body, style]}>{children}</Text>;
}

export function Button({
  children,
  onPress,
  disabled,
  loading,
  secondary,
  icon,
}: PropsWithChildren<{
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  secondary?: boolean;
  icon?: ReactNode;
}>) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        (disabled || loading) && styles.buttonDisabled,
        pressed && styles.buttonPressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={secondary ? colors.green : colors.white} />
      ) : (
        <>
          <Text
            style={[styles.buttonText, secondary && styles.buttonTextSecondary]}
          >
            {children}
          </Text>
          {icon}
        </>
      )}
    </Pressable>
  );
}

export function Tag({
  children,
  selected,
  onPress,
}: PropsWithChildren<{
  selected?: boolean;
  onPress?: () => void;
}>) {
  const content = (
    <Text style={[styles.tagText, selected && styles.tagTextSelected]}>
      {children}
    </Text>
  );
  if (!onPress) {
    return (
      <View style={[styles.tag, selected && styles.tagSelected]}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={[styles.tag, selected && styles.tagSelected]}
    >
      {content}
    </Pressable>
  );
}

function dateLabel(value: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: timezone,
    }).format(new Date(value));
  } catch {
    return new Date(value).toLocaleString();
  }
}

export function EventCard({
  event,
  onPress,
}: {
  event: EventSummary;
  onPress: () => void;
}) {
  const available = Math.max(event.capacity - event.goingCount, 0);
  const badge =
    event.myInvitation === "pending"
      ? "INVITED"
      : event.status === "draft"
        ? "WAITING"
        : event.status === "published"
          ? "FREE"
          : event.status === "cancelled"
            ? "CANCELLED"
            : "PAST";
  const attendanceLabel =
    event.status === "draft"
      ? `${event.minParticipants} yes responses needed to confirm`
      : event.status === "published"
        ? `${event.goingCount} going${available > 0 ? " · " + available + " spots" : " · at capacity"}`
        : `${event.goingCount} RSVP${event.goingCount === 1 ? "" : "s"}`;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.eventCard, pressed && styles.cardPressed]}
    >
      <View style={styles.eventHeader}>
        <View style={styles.eventIcon}>
          <CalendarDays color={colors.green} size={20} strokeWidth={2} />
        </View>
        <View style={styles.freePill}>
          <Text
            style={[
              styles.freeText,
              event.status === "cancelled" && styles.cancelledText,
            ]}
          >
            {badge}
          </Text>
        </View>
      </View>
      <Text style={styles.eventTitle}>{event.title}</Text>
      <Text style={styles.eventDescription} numberOfLines={2}>
        {event.description}
      </Text>
      <View style={styles.eventMeta}>
        <CalendarDays color={colors.muted} size={15} />
        <Text style={styles.metaText}>
          {dateLabel(event.startsAt, event.timezone)}
        </Text>
      </View>
      <View style={styles.eventMeta}>
        <MapPin color={colors.muted} size={15} />
        <Text style={styles.metaText}>
          {event.venue.name} · {event.venue.neighborhood}
        </Text>
      </View>
      <View style={styles.eventFooter}>
        <View style={styles.attendance}>
          <Users color={colors.green} size={15} />
          <Text style={styles.attendanceText}>{attendanceLabel}</Text>
        </View>
        <ArrowRight color={colors.green} size={18} />
      </View>
    </Pressable>
  );
}

export function InlineNotice({
  children,
  error = false,
}: PropsWithChildren<{ error?: boolean }>) {
  return (
    <View style={[styles.notice, error && styles.noticeError]}>
      <Text style={[styles.noticeText, error && styles.noticeTextError]}>
        {children}
      </Text>
    </View>
  );
}

export function SectionHeading({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  screenContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  eyebrow: {
    color: colors.green,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.3,
    textTransform: "uppercase",
  },
  title: {
    color: colors.ink,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -1.1,
    lineHeight: 38,
  },
  body: { color: colors.muted, fontSize: 15, lineHeight: 23 },
  button: {
    minHeight: 54,
    backgroundColor: colors.green,
    borderRadius: 18,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  buttonSecondary: {
    backgroundColor: colors.mint,
    borderWidth: 1,
    borderColor: "#C9E0D5",
  },
  buttonDisabled: { opacity: 0.55 },
  buttonPressed: { transform: [{ scale: 0.985 }] },
  buttonText: { color: colors.white, fontSize: 16, fontWeight: "700" },
  buttonTextSecondary: { color: colors.greenDark },
  tag: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  tagSelected: { backgroundColor: colors.mint, borderColor: "#B7D8C9" },
  tagText: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  tagTextSelected: { color: colors.greenDark },
  eventCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 12,
    shadowColor: colors.shadow,
    shadowOpacity: 0.035,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 1,
  },
  cardPressed: { opacity: 0.88, transform: [{ scale: 0.995 }] },
  eventHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  eventIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  freePill: {
    backgroundColor: colors.coralSoft,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  freeText: {
    color: "#A74D36",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  cancelledText: { color: colors.danger },
  eventTitle: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: "700",
    letterSpacing: -0.25,
    lineHeight: 24,
  },
  eventDescription: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  eventMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  metaText: { color: colors.muted, fontSize: 13, flex: 1 },
  eventFooter: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 12,
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  attendance: { flexDirection: "row", alignItems: "center", gap: 7 },
  attendanceText: { color: colors.greenDark, fontSize: 12, fontWeight: "700" },
  notice: {
    borderRadius: 16,
    backgroundColor: colors.mintSoft,
    padding: 14,
  },
  noticeError: { backgroundColor: colors.coralSoft },
  noticeText: { color: colors.greenDark, fontSize: 13, lineHeight: 19 },
  noticeTextError: { color: colors.danger },
  sectionHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: "700" },
});
