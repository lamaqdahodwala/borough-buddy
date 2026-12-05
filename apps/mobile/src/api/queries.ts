import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { authAdapter, devTools } from '@/api/client';
import type {
  RsvpDecision,
  SafetyActionRequest,
  UpdateProfileInput,
  UserProfile,
} from '@/api/contracts';
import { isApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthContext';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) =>
          failureCount < 2 &&
          !(isApiError(error) && ['unauthorized', 'not_found', 'validation'].includes(error.code)),
      },
      mutations: { retry: false },
    },
  });
}

/** Every key is scoped by user so switching demo accounts can never show another user's cache. */
export const queryKeys = {
  all: (userId: string) => ['user', userId] as const,
  me: (userId: string) => ['user', userId, 'me'] as const,
  homeFeed: (userId: string) => ['user', userId, 'homeFeed'] as const,
  groups: (userId: string) => ['user', userId, 'groups'] as const,
  meetup: (userId: string, id: string) => ['user', userId, 'meetup', id] as const,
  venue: (userId: string, id: string) => ['user', userId, 'venue', id] as const,
  demoAccounts: ['demoAccounts'] as const,
  devSettings: ['devSettings'] as const,
};

function useSessionScope() {
  const { api, session } = useAuth();
  return { api, userId: session?.userId ?? 'anonymous', enabled: Boolean(api) };
}

function requireApi<T>(api: T | null): T {
  if (!api) throw new Error('Not signed in');
  return api;
}

export function useMe() {
  const { api, userId, enabled } = useSessionScope();
  return useQuery({
    queryKey: queryKeys.me(userId),
    queryFn: () => requireApi(api).getMe(),
    enabled,
  });
}

export function useUpdateProfile() {
  const { api, userId } = useSessionScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) => requireApi(api).updateProfile(input),
    onSuccess: (profile: UserProfile) => {
      queryClient.setQueryData(queryKeys.me(userId), profile);
      void queryClient.invalidateQueries({ queryKey: queryKeys.homeFeed(userId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.groups(userId) });
    },
  });
}

export function useHomeFeed() {
  const { api, userId, enabled } = useSessionScope();
  return useQuery({
    queryKey: queryKeys.homeFeed(userId),
    queryFn: () => requireApi(api).getHomeFeed(),
    enabled,
  });
}

export function useRespondToMeetup() {
  const { api, userId } = useSessionScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ meetupId, decision }: { meetupId: string; decision: RsvpDecision }) =>
      requireApi(api).respondToMeetup(meetupId, decision),
    onSuccess: (meetup) => {
      queryClient.setQueryData(queryKeys.meetup(userId, meetup.id), meetup);
      void queryClient.invalidateQueries({ queryKey: queryKeys.homeFeed(userId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.groups(userId) });
    },
  });
}

export function useGroups() {
  const { api, userId, enabled } = useSessionScope();
  return useQuery({
    queryKey: queryKeys.groups(userId),
    queryFn: () => requireApi(api).getGroups(),
    enabled,
  });
}

export function useMeetup(id: string) {
  const { api, userId, enabled } = useSessionScope();
  return useQuery({
    queryKey: queryKeys.meetup(userId, id),
    queryFn: () => requireApi(api).getMeetupById(id),
    enabled: enabled && id.length > 0,
  });
}

export function useVenue(id: string) {
  const { api, userId, enabled } = useSessionScope();
  return useQuery({
    queryKey: queryKeys.venue(userId, id),
    queryFn: () => requireApi(api).getVenueById(id),
    enabled: enabled && id.length > 0,
  });
}

export function useSubmitSafetyAction() {
  const { api } = useSessionScope();
  return useMutation({
    mutationFn: (payload: SafetyActionRequest) => requireApi(api).submitSafetyAction(payload),
  });
}

// ---------- Mock mode only ----------

export function useDemoAccounts() {
  return useQuery({
    queryKey: queryKeys.demoAccounts,
    queryFn: () => authAdapter.listDemoAccounts?.() ?? Promise.resolve([]),
    enabled: Boolean(authAdapter.listDemoAccounts),
  });
}

export function useDevSettings() {
  return useQuery({
    queryKey: queryKeys.devSettings,
    queryFn: () => requireApi(devTools).getSettings(),
    enabled: Boolean(devTools),
  });
}

export function useUpdateDevSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      change: { forceEmptyNearby: boolean } | { simulateError: boolean } | { reset: true },
    ) => {
      const tools = requireApi(devTools);
      if ('reset' in change) await tools.resetDemoData();
      else if ('forceEmptyNearby' in change)
        await tools.setForceEmptyNearby(change.forceEmptyNearby);
      else await tools.setSimulateError(change.simulateError);
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
