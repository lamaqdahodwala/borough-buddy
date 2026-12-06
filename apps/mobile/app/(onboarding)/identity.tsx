import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';

import { AppText, Card, SwitchRow, TextField } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { identityStepSchema } from '@/onboarding/steps';

type Input = z.input<typeof identityStepSchema>;
type Output = z.output<typeof identityStepSchema>;

export default function IdentityStep() {
  const { profile, save, saving, error } = useOnboardingStep('identity');
  const { control, handleSubmit, formState } = useForm<Input, unknown, Output>({
    resolver: zodResolver(identityStepSchema),
    defaultValues: {
      firstName: profile.firstName,
      ageEligible22To35: profile.ageEligible22To35,
    },
  });

  return (
    <OnboardingFrame
      step="identity"
      title="First, what should we call you?"
      subtitle="Your group only ever sees your first name."
      onContinue={handleSubmit(save)}
      saving={saving}
      error={error}
    >
      <Card>
        <Controller
          control={control}
          name="firstName"
          render={({ field }) => (
            <TextField
              label="First name"
              placeholder="e.g. Maya"
              autoCapitalize="words"
              autoComplete="given-name"
              textContentType="givenName"
              maxLength={40}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              errorText={formState.errors.firstName?.message}
              testID="onboarding-first-name"
            />
          )}
        />
        <Controller
          control={control}
          name="ageEligible22To35"
          render={({ field }) => (
            <SwitchRow
              label="I’m between 22 and 35"
              description="The East Village pilot is for renters aged 22–35. We never ask for or show your exact age."
              value={field.value}
              onValueChange={field.onChange}
              testID="onboarding-age-eligible"
            />
          )}
        />
        {formState.errors.ageEligible22To35 ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert">
            {formState.errors.ageEligible22To35.message}
          </AppText>
        ) : null}
      </Card>
    </OnboardingFrame>
  );
}
