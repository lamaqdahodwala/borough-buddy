import { Redirect } from "expo-router";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { ApiError, api } from "../src/api.js";
import { useAuthState } from "../src/providers.js";
import { colors } from "../src/theme.js";
import { Button } from "../src/components.js";

export default function IndexRoute() {
  const { ready, userId } = useAuthState();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: api.getMe,
    enabled: ready && Boolean(userId),
  });

  if (!ready || (userId && me.isPending)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.green} size="large" />
      </View>
    );
  }
  if (!userId) return <Redirect href="/welcome" />;
  if (me.isError) {
    if (me.error instanceof ApiError && me.error.status === 403) {
      return <Redirect href="/onboarding" />;
    }
    return (
      <View style={styles.loading}>
        <Text style={styles.errorTitle}>
          We couldn’t reach your neighborhood.
        </Text>
        <Text style={styles.errorBody}>
          Check that the Borough Buddy API is running and try again.
        </Text>
        <Button onPress={() => void me.refetch()}>Try again</Button>
      </View>
    );
  }
  if (!me.data?.resident.onboardingComplete) {
    return <Redirect href="/onboarding" />;
  }
  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    padding: 32,
  },
  errorTitle: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: "700",
    textAlign: "center",
  },
  errorBody: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
});
