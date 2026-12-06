import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen } from '@testing-library/react-native';
import { ExpoRoot } from 'expo-router';
import { getMockContext } from 'expo-router/testing-library';

import type { UpdateProfileInput } from '@/api/contracts';
import { __simulateReload, createMockApi, mockAuthAdapter } from '@/api/mockClient';
import { clearAccessToken, saveAccessToken } from '@/auth/tokenStorage';

/** Resolved from the Jest working directory (`apps/mobile`), like expo-router's `renderRouter`. */
const appContext = getMockContext('./app');

/**
 * Renders the real `app/` routes (root layout, providers and guards included). Same as
 * expo-router's `renderRouter`, minus its fake timers: the mock API, React Query and AsyncStorage
 * schedule real timeouts.
 */
export function renderApp(initialUrl = '/') {
  process.env.EXPO_ROUTER_IMPORT_MODE = 'sync';
  return render(
    <ExpoRoot
      context={appContext}
      location={initialUrl}
      linking={{ getInitialURL: () => initialUrl }}
    />,
  );
}

/** Unmounts the app and drops in-memory mock state; the next `renderApp` reads persisted storage. */
export async function simulateReload() {
  // Let in-flight mutations and navigation finish so the unmount doesn't overlap an open act() scope.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  await act(() => screen.unmount());
  __simulateReload();
}

export async function resetMockBackend() {
  await AsyncStorage.clear();
  await clearAccessToken();
  __simulateReload();
}

/** Signs in like the app does: the session token goes to (mocked) secure storage. */
export async function signInDemo(userId: string) {
  const session = await mockAuthAdapter.signInAsDemo!(userId);
  await saveAccessToken(session.accessToken);
  return { session, api: createMockApi(session) };
}

export async function signUpNewUser(email: string) {
  const session = await mockAuthAdapter.verifyEmailCode(email);
  await saveAccessToken(session.accessToken);
  return { session, api: createMockApi(session) };
}

export const onboardedAnswers: UpdateProfileInput = {
  firstName: 'Ana',
  ageEligible22To35: true,
  area: 'st_marks',
  interests: ['board_games', 'photography'],
  availability: [{ day: 'sat', block: 'morning' }],
  meetupInviteConsent: true,
  onboardingCompleted: true,
};
