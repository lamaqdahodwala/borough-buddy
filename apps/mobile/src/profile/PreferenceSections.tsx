import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import type { z } from 'zod';

import {
  DaySchema,
  GroupSizeSchema,
  IndoorOutdoorPrefSchema,
  InterestTagSchema,
  NeighborhoodAreaSchema,
  TimeBlockSchema,
  WalkMinutesSchema,
  dayLabels,
  indoorOutdoorLabels,
  interestLabels,
  neighborhoodAreaLabels,
  timeBlockLabels,
  type AvailabilitySlot,
  type UserProfile,
} from '@/api/contracts';
import { AppText, Chip } from '@/components';
import {
  availabilityStepSchema,
  environmentStepSchema,
  groupSizeStepSchema,
  interestsStepSchema,
  neighborhoodStepSchema,
  walkingDistanceStepSchema,
} from '@/onboarding/steps';
import { EditableSection, useSectionSave } from '@/profile/EditableSection';
import { spacing } from '@/theme/tokens';

// Each section edits one onboarding step's answers with that step's Zod schema and the same
// chip pickers as the onboarding screens.

interface SectionProps {
  profile: UserProfile;
}

const PRIVATE_LABEL = 'Private — never shown to your group';

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <AppText variant="caption" tone="danger" accessibilityRole="alert">
      {message}
    </AppText>
  );
}

export function AreaSection({ profile }: SectionProps) {
  const section = useSectionSave();
  const { control, handleSubmit, reset, formState } = useForm<
    z.input<typeof neighborhoodStepSchema>,
    unknown,
    z.output<typeof neighborhoodStepSchema>
  >({
    resolver: zodResolver(neighborhoodStepSchema),
    defaultValues: { area: profile.area ?? undefined },
  });

  return (
    <EditableSection
      title="Rough area"
      summary={profile.area ? neighborhoodAreaLabels[profile.area] : 'Not set'}
      privacyLabel={PRIVATE_LABEL}
      editing={section.editing}
      saving={section.saving}
      error={section.error}
      onEdit={() => {
        reset({ area: profile.area ?? undefined });
        section.startEditing();
      }}
      onCancel={section.cancel}
      onSave={handleSubmit(section.save)}
      testID="profile-area"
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
      <FieldError message={formState.errors.area?.message} />
      <AppText variant="caption" tone="muted">
        We never ask for your street address or GPS location.
      </AppText>
    </EditableSection>
  );
}

export function InterestsSection({ profile }: SectionProps) {
  const section = useSectionSave();
  const { control, handleSubmit, reset, formState } = useForm<
    z.input<typeof interestsStepSchema>,
    unknown,
    z.output<typeof interestsStepSchema>
  >({
    resolver: zodResolver(interestsStepSchema),
    defaultValues: { interests: profile.interests },
  });
  const count = useWatch({ control, name: 'interests' }).length;

  return (
    <EditableSection
      title="Interests"
      summary={profile.interests.map((i) => interestLabels[i]).join(' · ') || 'None yet'}
      privacyLabel="Your group sees the interests you share"
      editing={section.editing}
      saving={section.saving}
      error={section.error}
      onEdit={() => {
        reset({ interests: profile.interests });
        section.startEditing();
      }}
      onCancel={section.cancel}
      onSave={handleSubmit(section.save)}
      testID="profile-interests"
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
    </EditableSection>
  );
}

const sameSlot = (a: AvailabilitySlot, b: AvailabilitySlot) =>
  a.day === b.day && a.block === b.block;

function availabilitySummary(slots: AvailabilitySlot[]): string {
  if (slots.length === 0) return 'Not set';
  return DaySchema.options
    .flatMap((day) =>
      TimeBlockSchema.options
        .filter((block) => slots.some((s) => sameSlot(s, { day, block })))
        .map((block) => `${dayLabels[day]} ${timeBlockLabels[block].toLowerCase()}`),
    )
    .join(', ');
}

export function AvailabilitySection({ profile }: SectionProps) {
  const section = useSectionSave();
  const { control, handleSubmit, reset, formState } = useForm<
    z.input<typeof availabilityStepSchema>,
    unknown,
    z.output<typeof availabilityStepSchema>
  >({
    resolver: zodResolver(availabilityStepSchema),
    defaultValues: { availability: profile.availability },
  });

  return (
    <EditableSection
      title="When you’re usually free"
      summary={availabilitySummary(profile.availability)}
      privacyLabel={PRIVATE_LABEL}
      editing={section.editing}
      saving={section.saving}
      error={section.error}
      onEdit={() => {
        reset({ availability: profile.availability });
        section.startEditing();
      }}
      onCancel={section.cancel}
      onSave={handleSubmit(section.save)}
      testID="profile-availability"
    >
      <Controller
        control={control}
        name="availability"
        render={({ field }) => (
          <View style={styles.days}>
            {DaySchema.options.map((day) => (
              <View key={day} style={styles.dayRow}>
                <AppText variant="label">{dayLabels[day]}</AppText>
                <View style={styles.wrap}>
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
          </View>
        )}
      />
      <FieldError message={formState.errors.availability?.message} />
    </EditableSection>
  );
}

const groupSizes = GroupSizeSchema.options.map((option) => option.value);

export function GroupSizeSection({ profile }: SectionProps) {
  const section = useSectionSave();
  const { control, handleSubmit, reset } = useForm<
    z.input<typeof groupSizeStepSchema>,
    unknown,
    z.output<typeof groupSizeStepSchema>
  >({
    resolver: zodResolver(groupSizeStepSchema),
    defaultValues: { preferredGroupSize: profile.preferredGroupSize },
  });

  return (
    <EditableSection
      title="Preferred group size"
      summary={`${profile.preferredGroupSize} people, including you`}
      editing={section.editing}
      saving={section.saving}
      error={section.error}
      onEdit={() => {
        reset({ preferredGroupSize: profile.preferredGroupSize });
        section.startEditing();
      }}
      onCancel={section.cancel}
      onSave={handleSubmit(section.save)}
      testID="profile-group-size"
    >
      <Controller
        control={control}
        name="preferredGroupSize"
        render={({ field }) => (
          <View style={styles.wrap}>
            {groupSizes.map((size) => (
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
    </EditableSection>
  );
}

const minuteOptions = WalkMinutesSchema.options.map((option) => option.value);

export function WalkingDistanceSection({ profile }: SectionProps) {
  const section = useSectionSave();
  const { control, handleSubmit, reset } = useForm<
    z.input<typeof walkingDistanceStepSchema>,
    unknown,
    z.output<typeof walkingDistanceStepSchema>
  >({
    resolver: zodResolver(walkingDistanceStepSchema),
    defaultValues: { maxWalkMinutes: profile.maxWalkMinutes },
  });

  return (
    <EditableSection
      title="Walking distance"
      summary={`Up to ${profile.maxWalkMinutes} min`}
      editing={section.editing}
      saving={section.saving}
      error={section.error}
      onEdit={() => {
        reset({ maxWalkMinutes: profile.maxWalkMinutes });
        section.startEditing();
      }}
      onCancel={section.cancel}
      onSave={handleSubmit(section.save)}
      testID="profile-walk"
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
    </EditableSection>
  );
}

export function EnvironmentSection({ profile }: SectionProps) {
  const section = useSectionSave();
  const { control, handleSubmit, reset } = useForm<
    z.input<typeof environmentStepSchema>,
    unknown,
    z.output<typeof environmentStepSchema>
  >({
    resolver: zodResolver(environmentStepSchema),
    defaultValues: { indoorOutdoor: profile.indoorOutdoor },
  });

  return (
    <EditableSection
      title="Indoors or outdoors"
      summary={indoorOutdoorLabels[profile.indoorOutdoor]}
      editing={section.editing}
      saving={section.saving}
      error={section.error}
      onEdit={() => {
        reset({ indoorOutdoor: profile.indoorOutdoor });
        section.startEditing();
      }}
      onCancel={section.cancel}
      onSave={handleSubmit(section.save)}
      testID="profile-environment"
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
    </EditableSection>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  days: {
    gap: spacing.md,
  },
  dayRow: {
    gap: spacing.xs,
  },
});
