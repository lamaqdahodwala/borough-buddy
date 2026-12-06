import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import { GroupSizeSchema } from '@/api/contracts';
import { AppText, Chip } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { groupSizeStepSchema } from '@/onboarding/steps';
import { spacing } from '@/theme/tokens';

type Input = z.input<typeof groupSizeStepSchema>;
type Output = z.output<typeof groupSizeStepSchema>;

const sizes = GroupSizeSchema.options.map((option) => option.value);

export default function GroupSizeStep() {
  const { profile, save, saving, error } = useOnboardingStep('group-size');
  const { control, handleSubmit } = useForm<Input, unknown, Output>({
    resolver: zodResolver(groupSizeStepSchema),
    defaultValues: { preferredGroupSize: profile.preferredGroupSize },
  });

  return (
    <OnboardingFrame
      step="group-size"
      title="How big a group feels right?"
      subtitle="Including you. Smaller groups are cozier; bigger ones keep conversation flowing."
      onContinue={handleSubmit(save)}
      saving={saving}
      error={error}
    >
      <Controller
        control={control}
        name="preferredGroupSize"
        render={({ field }) => (
          <View style={styles.wrap}>
            {sizes.map((size) => (
              <Chip
                key={size}
                label={`${size} people`}
                selected={field.value === size}
                onPress={() => field.onChange(size)}
                testID={`group-size-${size}`}
              />
            ))}
          </View>
        )}
      />
      <AppText variant="caption" tone="muted">
        It’s a preference, not a promise — groups are always 4 to 6 neighbors.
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
