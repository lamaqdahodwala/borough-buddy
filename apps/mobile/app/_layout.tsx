import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";
import { AppProviders } from "../src/providers";
import { colors } from "../src/theme";

function NotificationRoutes() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (
      !response ||
      response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
    )
      return;
    const eventId = response.notification.request.content.data?.eventId;
    if (typeof eventId === "string") {
      router.push({ pathname: "/events/[id]", params: { id: eventId } });
    } else {
      router.push("/(tabs)/notifications");
    }
    void Notifications.clearLastNotificationResponseAsync();
  }, [response, router]);

  return null;
}

export default function RootLayout() {
  return (
    <AppProviders>
      <StatusBar style="dark" />
      {Platform.OS !== "web" && <NotificationRoutes />}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
          animation: "fade_from_bottom",
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="welcome" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="events/[id]" />
      </Stack>
    </AppProviders>
  );
}
