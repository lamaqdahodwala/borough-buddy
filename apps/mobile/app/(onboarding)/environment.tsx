import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import { IndoorOutdoorPrefSchema, indoorOutdoorLabels } from '@/api/contracts';
import { AppText, Chip } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { environmentStepSchema } from '@/onboarding/steps';
import { spacing } from '@/theme/tokens';

type Input = z.input<typeof environmentStepSchema>;
type Output = z.output<typeof environmentStepSchema>;

export default function EnvironmentStep() {
  const { profile, save, saving, error } = useOnboardingStep('environment');
  const { control, handleSubmit } = useForm<Input, unknown, Output>({
    resolver: zodResolver(environmentStepSchema),
    defaultValues: { indoorOutdoor: profile.indoorOutdoor },
  });

  return (
    <OnboardingFrame
      step="environment"
      title="Indoors or outdoors?"
      subtitle="Parks, plazas and gardens are outdoors; libraries and some public spaces are indoors."
      onContinue={handleSubmit(save)}
      saving={saving}
      error={error}
    >
      <Controller
        control={control}
        name="indoorOutdoor"
        render={({ field }) => (
          <View style={styles.wrap}>
            {IndoorOutdoorPrefSchema.options.map((pref) => (
              <Chip
                key={pref}
                label={indoorOutdoorLabels[pref]}
                selected={field.value === pref}
                onPress={() => field.onChange(pref)}
                testID={`environment-${pref}`}
              />
            ))}
          </View>
        )}
      />
      <AppText variant="caption" tone="muted">
        Every place we suggest is free and open to the public.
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
