import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { userMessageFor } from '@/api/errors';
import { createQueryClient, useMe } from '@/api/queries';
import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { Button, ErrorState, LoadingState, Screen } from '@/components';
import { colors } from '@/theme/tokens';

function RootNavigator() {
  const { status, signOut } = useAuth();
  const me = useMe();
  const signedIn = status === 'signedIn';

  if (status === 'loading' || (signedIn && me.isPending)) {
    return (
      <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <LoadingState message="Opening Borough Buddy…" />
      </Screen>
    );
  }

  if (signedIn && !me.data) {
    return (
      <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <ErrorState message={userMessageFor(me.error)} onRetry={() => me.refetch()} />
        <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
      </Screen>
    );
  }

  const onboarded = me.data?.onboardingCompleted === true;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        <Stack.Protected guard={onboarded} redirectTo="/identity">
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded} redirectTo="/">
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
