import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import { AppText, Card, SwitchRow } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { consentStepSchema } from '@/onboarding/steps';
import { spacing } from '@/theme/tokens';

type Input = z.input<typeof consentStepSchema>;
type Output = z.output<typeof consentStepSchema>;

const commitments = [
  'We never RSVP or accept an invitation for you. You decide on every meetup.',
  'Meetups are only at free, public places — never anyone’s home.',
  'Your area, free times, age and feedback stay private. Your group sees your first name and shared interests only.',
  'You can turn invitations off or delete your account at any time.',
];

export default function ConsentStep() {
  const { profile, save, saving, error } = useOnboardingStep('consent');
  const { control, handleSubmit, formState } = useForm<Input, unknown, Output>({
    resolver: zodResolver(consentStepSchema),
    defaultValues: {
      meetupInviteConsent: profile.meetupInviteConsent,
      notificationsEnabled: profile.notificationsEnabled,
    },
  });

  return (
    <OnboardingFrame
      step="consent"
      title="Can we invite you to meetups?"
      subtitle="We only put you in a group and send invitations if you say yes."
      onContinue={handleSubmit(save)}
      continueLabel="Finish"
      saving={saving}
      error={error}
    >
      <Card tone="muted">
        <AppText variant="bodyStrong">Our promises</AppText>
        {commitments.map((line) => (
          <View key={line} style={styles.bullet}>
            <AppText tone="muted">•</AppText>
            <AppText variant="caption" tone="muted" style={styles.bulletText}>
              {line}
            </AppText>
          </View>
        ))}
      </Card>
      <Card>
        <Controller
          control={control}
          name="meetupInviteConsent"
          render={({ field }) => (
            <SwitchRow
              label="Yes, match me with neighbors"
              description="Put me in a small group and send me meetup invitations to accept or decline."
              value={field.value}
              onValueChange={field.onChange}
              testID="onboarding-invite-consent"
            />
          )}
        />
        {formState.errors.meetupInviteConsent ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert">
            {formState.errors.meetupInviteConsent.message}
          </AppText>
        ) : null}
        <Controller
          control={control}
          name="notificationsEnabled"
          render={({ field }) => (
            <SwitchRow
              label="Notifications"
              description="Tell me when an invitation arrives or plans change."
              value={field.value}
              onValueChange={field.onChange}
              testID="onboarding-notifications"
            />
          )}
        />
      </Card>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  bullet: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  bulletText: {
    flex: 1,
  },
});
