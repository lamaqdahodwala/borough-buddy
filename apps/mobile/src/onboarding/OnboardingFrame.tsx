import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { AppText, Button, Screen } from '@/components';
import {
  ONBOARDING_STEPS,
  previousStep,
  stepHrefs,
  stepIndex,
  type OnboardingStep,
} from '@/onboarding/steps';
import { colors, radii, spacing } from '@/theme/tokens';

export interface OnboardingFrameProps {
  step: OnboardingStep;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onContinue: () => void;
  continueLabel?: string;
  saving: boolean;
  error: string | null;
}

export function OnboardingFrame({
  step,
  title,
  subtitle,
  children,
  onContinue,
  continueLabel = 'Continue',
  saving,
  error,
}: OnboardingFrameProps) {
  const router = useRouter();
  const { signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const position = stepIndex(step) + 1;
  const total = ONBOARDING_STEPS.length;
  const previous = previousStep(step);

  const goBack = () => {
    if (!previous) return;
    if (router.canGoBack()) router.back();
    else router.replace(stepHrefs[previous]);
  };

  return (
    <Screen testID={`onboarding-${step}`}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {previous ? (
            <Button label="Back" variant="ghost" size="sm" onPress={goBack} disabled={saving} />
          ) : (
            <View />
          )}
          <Button
            label="Sign out"
            variant="ghost"
            size="sm"
            loading={signingOut}
            disabled={saving}
            onPress={async () => {
              setSigningOut(true);
              await signOut();
            }}
          />
        </View>
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityLabel={`Step ${position} of ${total}`}
          accessibilityValue={{ min: 0, max: total, now: position }}
        >
          <View style={[styles.fill, { width: `${(position / total) * 100}%` }]} />
        </View>
        <AppText variant="label" tone="muted">
          Step {position} of {total}
        </AppText>
      </View>

      <View style={styles.titleBlock}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
      </View>

      {children}

      {error ? (
        <AppText tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}

      <Button
        label={continueLabel}
        onPress={onContinue}
        loading={saving}
        fullWidth
        testID="onboarding-continue"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  track: {
    height: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  titleBlock: {
    gap: spacing.sm,
  },
});
