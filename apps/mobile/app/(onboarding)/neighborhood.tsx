import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import { NeighborhoodAreaSchema, neighborhoodAreaLabels } from '@/api/contracts';
import { AppText, Card, Chip } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { neighborhoodStepSchema } from '@/onboarding/steps';
import { spacing } from '@/theme/tokens';

type Input = z.input<typeof neighborhoodStepSchema>;
type Output = z.output<typeof neighborhoodStepSchema>;

export default function NeighborhoodStep() {
  const { profile, save, saving, error } = useOnboardingStep('neighborhood');
  const { control, handleSubmit, formState } = useForm<Input, unknown, Output>({
    resolver: zodResolver(neighborhoodStepSchema),
    defaultValues: { area: profile.area ?? undefined },
  });

  return (
    <OnboardingFrame
      step="neighborhood"
      title="Roughly where in the East Village do you live?"
      subtitle="Pick the closest area. We use it to keep meetups a short walk away."
      onContinue={handleSubmit(save)}
      saving={saving}
      error={error}
    >
      <Controller
        control={control}
        name="area"
        render={({ field }) => (
          <View style={styles.wrap}>
            {NeighborhoodAreaSchema.options.map((area) => (
              <Chip
                key={area}
                label={neighborhoodAreaLabels[area]}
                selected={field.value === area}
                onPress={() => field.onChange(area)}
                testID={`area-${area}`}
              />
            ))}
          </View>
        )}
      />
      {formState.errors.area ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert">
          {formState.errors.area.message}
        </AppText>
      ) : null}
      <Card tone="muted">
        <AppText variant="bodyStrong">Your exact address stays private</AppText>
        <AppText variant="caption" tone="muted">
          We never ask for your street address or GPS location. Your area is never shown to other
          people — they only see the public place where you’ll meet.
        </AppText>
      </Card>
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
