import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import { InterestTagSchema, MIN_INTERESTS, interestLabels } from '@/api/contracts';
import { AppText, Chip } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { interestsStepSchema } from '@/onboarding/steps';
import { spacing } from '@/theme/tokens';

type Input = z.input<typeof interestsStepSchema>;
type Output = z.output<typeof interestsStepSchema>;

export default function InterestsStep() {
  const { profile, save, saving, error } = useOnboardingStep('interests');
  const { control, handleSubmit, formState } = useForm<Input, unknown, Output>({
    resolver: zodResolver(interestsStepSchema),
    defaultValues: { interests: profile.interests },
  });
  const count = useWatch({ control, name: 'interests' }).length;

  return (
    <OnboardingFrame
      step="interests"
      title="What are you into?"
      subtitle={`Pick at least ${MIN_INTERESTS}. We match you with neighbors who share a few.`}
      onContinue={handleSubmit(save)}
      saving={saving}
      error={error}
    >
      <Controller
        control={control}
        name="interests"
        render={({ field }) => (
          <View style={styles.wrap}>
            {InterestTagSchema.options.map((interest) => {
              const selected = field.value.includes(interest);
              return (
                <Chip
                  key={interest}
                  label={interestLabels[interest]}
                  selected={selected}
                  onPress={() =>
                    field.onChange(
                      selected
                        ? field.value.filter((i) => i !== interest)
                        : [...field.value, interest],
                    )
                  }
                  testID={`interest-${interest}`}
                />
              );
            })}
          </View>
        )}
      />
      <AppText
        variant="caption"
        tone={formState.errors.interests ? 'danger' : 'muted'}
        accessibilityLiveRegion="polite"
      >
        {formState.errors.interests?.message ?? `${count} selected`}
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
