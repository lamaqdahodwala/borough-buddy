import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  HeartHandshake,
  LockKeyhole,
  LogOut,
  MapPin,
  SlidersHorizontal,
} from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { ApiError, api } from "../../src/api.js";
import { authClient } from "../../src/auth-client.js";
import {
  Body,
  Button,
  Eyebrow,
  InlineNotice,
  Screen,
  Title,
} from "../../src/components.js";
import { useAuthState } from "../../src/providers.js";
import { colors } from "../../src/theme.js";

export default function ProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refresh } = useAuthState();
  const me = useQuery({ queryKey: ["me"], queryFn: api.getMe });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pushLoading, setPushLoading] = useState(false);
  const signOut = useMutation({
    mutationFn: async () => {
      const result = await authClient.signOut();
      if (result.error) throw new Error("Sign out failed");
    },
    onSuccess: async () => {
      queryClient.clear();
      await refresh();
      router.replace("/welcome");
    },
  });

  const enablePush = async () => {
    setError(null);
    setNotice(null);
    if (Platform.OS === "web") {
      setError(
        "Device notifications are available in the iOS and Android apps.",
      );
      return;
    }
    if (!Device.isDevice) {
      setError("Push notifications need a physical phone or tablet.");
      return;
    }
    const projectId =
      Constants.easConfig?.projectId ??
      Constants.expoConfig?.extra?.eas?.projectId ??
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
    if (!projectId) {
      setError(
        "Push setup needs the Expo project ID from the app build settings.",
      );
      return;
    }
    setPushLoading(true);
    try {
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("gatherings", {
          name: "Gathering updates",
          importance: Notifications.AndroidImportance.DEFAULT,
          vibrationPattern: [0, 180, 120, 180],
          lightColor: colors.green,
        });
      }
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted)
        permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) {
        setError(
          "Notifications are off. You can enable them in your phone settings.",
        );
        return;
      }
      const result = await Notifications.getExpoPushTokenAsync({ projectId });
      await api.registerPushToken(
        result.data,
        Platform.OS === "ios" ? "ios" : "android",
      );
      setNotice("You’re set. Gathering updates can now reach this device.");
    } catch {
      setError(
        "We couldn’t register this device. Please try again in a moment.",
      );
    } finally {
      setPushLoading(false);
    }
  };

  if (me.isPending) {
    return (
      <Screen>
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Loading your profile…</Text>
        </View>
      </Screen>
    );
  }
  if (me.isError && me.error instanceof ApiError && me.error.status === 403) {
    return (
      <Screen>
        <Eyebrow>Your account</Eyebrow>
        <Title>Join your building first.</Title>
        <Button onPress={() => router.replace("/onboarding")}>
          Enter invite code
        </Button>
      </Screen>
    );
  }
  if (me.isError || !me.data) {
    return (
      <Screen>
        <Eyebrow>Your account</Eyebrow>
        <Title>We couldn’t load your profile.</Title>
        <Button onPress={() => void me.refetch()}>Try again</Button>
      </Screen>
    );
  }

  const { resident, building } = me.data;
  const firstName = resident.firstName ?? "Neighbor";
  return (
    <Screen>
      <Eyebrow>Your neighborhood</Eyebrow>
      <View style={styles.profileHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {firstName.charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.nameBlock}>
          <Title style={styles.name}>{firstName}</Title>
          <Text style={styles.neighborhood}>{building.neighborhood}</Text>
        </View>
      </View>

      <View style={styles.buildingCard}>
        <View style={styles.buildingIcon}>
          <MapPin color={colors.green} size={18} />
        </View>
        <View style={styles.buildingCopy}>
          <Text style={styles.buildingName}>{building.name}</Text>
          <Text style={styles.buildingSub}>Your private community</Text>
        </View>
        <View style={styles.memberPill}>
          <Text style={styles.memberText}>MEMBER</Text>
        </View>
      </View>

      <View style={styles.privacyCard}>
        <View style={styles.privacyIcon}>
          <LockKeyhole color={colors.green} size={17} />
        </View>
        <View style={styles.privacyCopy}>
          <Text style={styles.privacyTitle}>Your details stay yours.</Text>
          <Text style={styles.privacyBody}>
            The meetup planner only sees group totals. Your name, email, and
            home address are never shared with it.
          </Text>
        </View>
      </View>

      <View style={styles.preferencesCard}>
        <View style={styles.rowHeading}>
          <HeartHandshake color={colors.green} size={18} />
          <Text style={styles.cardHeading}>Your meetup preferences</Text>
        </View>
        <Text style={styles.preferenceLine}>
          {resident.interests
            .map((item) => item.replaceAll("-", " "))
            .join(" · ") || "Add a few things you enjoy"}
        </Text>
        {resident.accessibilityNeeds.length > 0 && (
          <Text style={styles.preferenceLine}>
            Access:{" "}
            {resident.accessibilityNeeds
              .map((item) => item.replaceAll("-", " "))
              .join(" · ")}
          </Text>
        )}
        <Text style={styles.preferenceLine}>
          {resident.optedInToPlanning
            ? "Included in meetup suggestions"
            : "Not included in meetup suggestions"}
        </Text>
        <Pressable
          onPress={() => router.push("/onboarding")}
          style={styles.editButton}
        >
          <SlidersHorizontal color={colors.green} size={16} />
          <Text style={styles.editText}>Edit preferences</Text>
        </Pressable>
      </View>

      <View style={styles.pushCard}>
        <View style={styles.rowHeading}>
          <BellRing color={colors.green} size={18} />
          <Text style={styles.cardHeading}>Never miss a meetup</Text>
        </View>
        <Text style={styles.preferenceLine}>
          Get gathering news and reminders on this device. You can change
          notification access in your phone settings.
        </Text>
        <Button
          onPress={() => void enablePush()}
          loading={pushLoading}
          secondary
        >
          Turn on device updates
        </Button>
      </View>

      {notice && <InlineNotice>{notice}</InlineNotice>}
      {error && <InlineNotice error>{error}</InlineNotice>}
      {signOut.isError && (
        <InlineNotice error>Couldn’t sign out. Try again.</InlineNotice>
      )}
      <Button
        secondary
        onPress={() => signOut.mutate()}
        loading={signOut.isPending}
        icon={<LogOut color={colors.greenDark} size={17} />}
      >
        Sign out
      </Button>
      <Text style={styles.version}>Borough Buddy · Private by design</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { minHeight: 160, alignItems: "center", justifyContent: "center" },
  loadingText: { color: colors.muted, fontSize: 13 },
  profileHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 8,
  },
  avatar: {
    width: 62,
    height: 62,
    borderRadius: 22,
    backgroundColor: colors.mint,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.greenDark, fontWeight: "800", fontSize: 25 },
  nameBlock: { gap: 3 },
  name: { fontSize: 29 },
  neighborhood: { color: colors.muted, fontSize: 13 },
  buildingCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    backgroundColor: colors.white,
    borderRadius: 19,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.line,
  },
  buildingIcon: {
    width: 39,
    height: 39,
    borderRadius: 14,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  buildingCopy: { flex: 1, gap: 3 },
  buildingName: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  buildingSub: { color: colors.muted, fontSize: 11 },
  memberPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: colors.mintSoft,
    borderRadius: 8,
  },
  memberText: {
    color: colors.green,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  privacyCard: {
    flexDirection: "row",
    gap: 10,
    padding: 15,
    borderRadius: 19,
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: "#DDECE3",
  },
  privacyIcon: {
    width: 31,
    height: 31,
    borderRadius: 11,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  privacyCopy: { flex: 1, gap: 4 },
  privacyTitle: { color: colors.greenDark, fontWeight: "700", fontSize: 13 },
  privacyBody: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  preferencesCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 10,
  },
  pushCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 11,
  },
  rowHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardHeading: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  preferenceLine: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  editButton: {
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  editText: { color: colors.green, fontWeight: "700", fontSize: 12 },
  version: {
    color: "#93A099",
    fontSize: 10,
    textAlign: "center",
    paddingBottom: 10,
  },
});
