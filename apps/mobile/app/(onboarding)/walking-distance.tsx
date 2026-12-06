import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import { WalkMinutesSchema } from '@/api/contracts';
import { AppText, Chip } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { walkingDistanceStepSchema } from '@/onboarding/steps';
import { spacing } from '@/theme/tokens';

type Input = z.input<typeof walkingDistanceStepSchema>;
type Output = z.output<typeof walkingDistanceStepSchema>;

const minuteOptions = WalkMinutesSchema.options.map((option) => option.value);

export default function WalkingDistanceStep() {
  const { profile, save, saving, error } = useOnboardingStep('walking-distance');
  const { control, handleSubmit } = useForm<Input, unknown, Output>({
    resolver: zodResolver(walkingDistanceStepSchema),
    defaultValues: { maxWalkMinutes: profile.maxWalkMinutes },
  });

  return (
    <OnboardingFrame
      step="walking-distance"
      title="How far are you happy to walk?"
      subtitle="We’ll only pick public places within this walk of your area."
      onContinue={handleSubmit(save)}
      saving={saving}
      error={error}
    >
      <Controller
        control={control}
        name="maxWalkMinutes"
        render={({ field }) => (
          <View style={styles.wrap}>
            {minuteOptions.map((minutes) => (
              <Chip
                key={minutes}
                label={`${minutes} min`}
                accessibilityLabel={`Up to ${minutes} minutes`}
                selected={field.value === minutes}
                onPress={() => field.onChange(minutes)}
                testID={`walk-${minutes}`}
              />
            ))}
          </View>
        )}
      />
      <AppText variant="caption" tone="muted">
        Walking times are approximate.
      </AppText>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
