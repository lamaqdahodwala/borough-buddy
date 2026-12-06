import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { UserProfileSchema, type UpdateProfileInput, type UserProfile } from '@/api/contracts';
import { userMessageFor } from '@/api/errors';
import { queryKeys, useMe, useUpdateProfile } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import { ErrorState, LoadingState, Screen } from '@/components';
import {
  firstIncompleteStep,
  isOnboardingStep,
  nextStep,
  resumeStep,
  stepHrefs,
  type OnboardingStep,
} from '@/onboarding/steps';
import { logger } from '@/utils/logger';

const lastStepKey = (userId: string) => `bb.onboarding.lastStep.${userId}`;

interface OnboardingContextValue {
  profile: UserProfile;
  markSaved: (step: OnboardingStep) => Promise<void>;
  clearProgress: () => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

/** Loads the saved profile + resume pointer and sends the user to the step they should be on. */
export function OnboardingProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.userId ?? 'anonymous';
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [resumed, setResumed] = useState(false);
  const resumeStarted = useRef(false);

  // Runs once per mount: the root layout only mounts onboarding after `me` has loaded.
  useEffect(() => {
    if (resumeStarted.current) return;
    resumeStarted.current = true;
    AsyncStorage.getItem(lastStepKey(userId))
      .catch(() => null)
      .then((value) => {
        const saved = isOnboardingStep(value) ? value : null;
        const current = queryClient.getQueryData<UserProfile>(queryKeys.me(userId));
        if (current) {
          const target = stepHrefs[resumeStep(current, saved)];
          if (pathname !== target) router.replace(target);
        }
        setResumed(true);
      });
  }, [userId, queryClient, pathname, router]);

  const profile = me.data;

  const markSaved = useCallback(
    async (step: OnboardingStep) => {
      await AsyncStorage.setItem(lastStepKey(userId), step).catch(() =>
        logger.warn('onboarding.progress_save_failed'),
      );
    },
    [userId],
  );

  const clearProgress = useCallback(async () => {
    await AsyncStorage.removeItem(lastStepKey(userId)).catch(() => undefined);
  }, [userId]);

  const value = useMemo(
    () => (profile ? { profile, markSaved, clearProgress } : null),
    [profile, markSaved, clearProgress],
  );

  if (me.isError && !profile) {
    return (
      <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <ErrorState message={userMessageFor(me.error)} onRetry={() => me.refetch()} />
      </Screen>
    );
  }
  if (!value || !resumed) {
    return (
      <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
        <LoadingState message="Picking up where you left off…" />
      </Screen>
    );
  }

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

/**
 * Per-screen helper: `save` persists the step's answers via `updateProfile`, then moves on.
 * The consent step validates the whole profile and flips `onboardingCompleted`; the root
 * layout guard then routes into the app.
 */
export function useOnboardingStep(step: OnboardingStep) {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error('useOnboardingStep must be used inside <OnboardingProvider>');
  const { profile, markSaved, clearProgress } = ctx;
  const updateProfile = useUpdateProfile();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(
    async (input: UpdateProfileInput) => {
      setError(null);
      const next = nextStep(step);
      const payload: UpdateProfileInput = next ? input : { ...input, onboardingCompleted: true };

      if (!next) {
        const full = UserProfileSchema.safeParse({ ...profile, ...payload });
        if (!full.success) {
          const missing = firstIncompleteStep({ ...profile, ...input });
          setError('A few earlier answers are missing. Let’s fill them in first.');
          if (missing) router.replace(stepHrefs[missing]);
          return;
        }
      }

      try {
        await updateProfile.mutateAsync(payload);
      } catch (e) {
        setError(userMessageFor(e));
        return;
      }

      if (next) {
        await markSaved(step);
        router.push(stepHrefs[next]);
      } else {
        await clearProgress();
        logger.info('onboarding.completed');
      }
    },
    [step, profile, updateProfile, markSaved, clearProgress, router],
  );

  return { profile, save, saving: updateProfile.isPending, error };
}
