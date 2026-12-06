import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import {
  DaySchema,
  TimeBlockSchema,
  dayLabels,
  timeBlockLabels,
  type AvailabilitySlot,
} from '@/api/contracts';
import { AppText, Badge, Card, Chip } from '@/components';
import { useOnboardingStep } from '@/onboarding/OnboardingContext';
import { OnboardingFrame } from '@/onboarding/OnboardingFrame';
import { availabilityStepSchema } from '@/onboarding/steps';
import { spacing } from '@/theme/tokens';

type Input = z.input<typeof availabilityStepSchema>;
type Output = z.output<typeof availabilityStepSchema>;

const sameSlot = (a: AvailabilitySlot, b: AvailabilitySlot) =>
  a.day === b.day && a.block === b.block;

export default function AvailabilityStep() {
  const { profile, save, saving, error } = useOnboardingStep('availability');
  const { control, handleSubmit, formState } = useForm<Input, unknown, Output>({
    resolver: zodResolver(availabilityStepSchema),
    defaultValues: { availability: profile.availability },
  });

  return (
    <OnboardingFrame
      step="availability"
      title="When are you usually free?"
      subtitle="Tap every time that usually works. We’ll only suggest meetups in these windows."
      onContinue={handleSubmit(save)}
      saving={saving}
      error={error}
    >
      <Badge label="Private — never shown to your group" tone="primary" />
      <Controller
        control={control}
        name="availability"
        render={({ field }) => (
          <Card>
            {DaySchema.options.map((day) => (
              <View key={day} style={styles.dayRow}>
                <AppText variant="bodyStrong">{dayLabels[day]}</AppText>
                <View style={styles.blocks}>
                  {TimeBlockSchema.options.map((block) => {
                    const slot = { day, block };
                    const selected = field.value.some((s) => sameSlot(s, slot));
                    return (
                      <Chip
                        key={block}
                        label={timeBlockLabels[block]}
                        accessibilityLabel={`${dayLabels[day]} ${timeBlockLabels[block]}`}
                        selected={selected}
                        onPress={() =>
                          field.onChange(
                            selected
                              ? field.value.filter((s) => !sameSlot(s, slot))
                              : [...field.value, slot],
                          )
                        }
                        testID={`slot-${day}-${block}`}
                      />
                    );
                  })}
                </View>
              </View>
            ))}
          </Card>
        )}
      />
      {formState.errors.availability ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert">
          {formState.errors.availability.message}
        </AppText>
      ) : null}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  dayRow: {
    gap: spacing.xs,
  },
  blocks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
