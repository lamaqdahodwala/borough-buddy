import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Check, LockKeyhole } from "lucide-react-native";
import { z } from "zod";
import {
  accessibilityNeedSchema,
  interestSchema,
  profileInputSchema,
  socialStyleSchema,
} from "@boroughbuddy/shared";
import { ApiError, api } from "../src/api.js";
import {
  Body,
  Button,
  Eyebrow,
  InlineNotice,
  Screen,
  Tag,
  Title,
} from "../src/components.js";
import { colors, spacing } from "../src/theme.js";

const profileFormSchema = profileInputSchema.omit({ isAdult: true });
type ProfileFormInput = z.input<typeof profileFormSchema>;
type ProfileForm = z.output<typeof profileFormSchema>;

const interestOptions = [
  "coffee",
  "walking",
  "running",
  "board-games",
  "books",
  "cooking",
  "art",
  "music",
  "fitness",
  "food",
  "gardening",
  "photography",
  "movies",
  "crafts",
] as const;
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const socialStyles = [
  ["easygoing", "Easygoing"],
  ["thoughtful", "Thoughtful"],
  ["energetic", "Energetic"],
  ["curious", "Curious"],
] as const;

export default function OnboardingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const join = useMutation({ mutationFn: api.joinBuilding });
  const save = useMutation({ mutationFn: api.saveProfile });
  const me = useQuery({ queryKey: ["me"], queryFn: api.getMe });
  const form = useForm<ProfileFormInput, unknown, ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      firstName: "",
      interests: ["coffee", "walking"],
      accessibilityNeeds: [],
      socialStyle: "easygoing",
      availability: [
        { weekday: 0, startMinute: 600, endMinute: 1200 },
        { weekday: 6, startMinute: 600, endMinute: 1200 },
      ],
      maxGroupSize: 8,
      maxWalkMinutes: 15,
      optedInToPlanning: true,
      consentVersion: "2026-12-01",
    },
  });
  const interests = form.watch("interests");
  const accessibilityNeeds = form.watch("accessibilityNeeds");
  const availability = form.watch("availability");
  const optedIn = form.watch("optedInToPlanning");
  const maxGroupSize = form.watch("maxGroupSize");
  const maxWalkMinutes = form.watch("maxWalkMinutes");

  useEffect(() => {
    if (!me.data?.resident.onboardingComplete) return;
    const { resident } = me.data;
    form.reset({
      firstName: resident.firstName ?? "",
      interests: resident.interests,
      accessibilityNeeds: resident.accessibilityNeeds,
      socialStyle: resident.socialStyle ?? "easygoing",
      availability: resident.availability,
      maxGroupSize: resident.maxGroupSize,
      maxWalkMinutes: resident.maxWalkMinutes,
      optedInToPlanning: resident.optedInToPlanning,
      consentVersion: "2026-12-01",
    });
    setAdultConfirmed(true);
  }, [form, me.data]);

  const toggleInterest = (value: (typeof interestOptions)[number]) => {
    const current = interests ?? [];
    const updated = current.includes(value)
      ? current.filter((interest) => interest !== value)
      : current.length < 8
        ? [...current, value]
        : current;
    form.setValue("interests", updated, { shouldValidate: true });
  };

  const toggleWeekday = (weekday: number) => {
    const current = availability ?? [];
    const existing = current.some((window) => window.weekday === weekday);
    const updated = existing
      ? current.filter((window) => window.weekday !== weekday)
      : [...current, { weekday, startMinute: 600, endMinute: 1200 }];
    form.setValue("availability", updated, { shouldValidate: true });
  };

  const toggleAccessibility = (
    need: z.infer<typeof accessibilityNeedSchema>,
  ) => {
    const current = accessibilityNeeds ?? [];
    form.setValue(
      "accessibilityNeeds",
      current.includes(need)
        ? current.filter((item) => item !== need)
        : [...current, need],
      { shouldValidate: true },
    );
  };

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    if (!adultConfirmed) {
      setError("Please confirm that you’re 18 or older.");
      return;
    }
    try {
      if (inviteCode.trim() && !me.data?.resident.onboardingComplete) {
        await join.mutateAsync(inviteCode.trim());
      }
      const profile = profileInputSchema.parse({
        ...values,
        isAdult: true,
        interests: values.interests as z.infer<typeof interestSchema>[],
        socialStyle: values.socialStyle as z.infer<typeof socialStyleSchema>,
      });
      await save.mutateAsync(profile);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      router.replace("/(tabs)");
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 403
          ? "Enter the invite code for your apartment community."
          : caught instanceof Error
            ? caught.message
            : "We couldn’t save your details. Try again.",
      );
    }
  });

  const busy = form.formState.isSubmitting || join.isPending || save.isPending;

  return (
    <Screen>
      <View style={styles.progressRow}>
        <View style={styles.progressTrack}>
          <View style={styles.progressFill} />
        </View>
        <Text style={styles.progressLabel}>A few quick steps</Text>
      </View>
      <Eyebrow>Make it feel like your neighborhood</Eyebrow>
      <Title>Let’s find your people nearby.</Title>
      <Body>
        Tell us what you enjoy and when you’re free. We’ll use that to suggest
        small public meetups.
      </Body>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your building invite</Text>
        <Text style={styles.helper}>
          Use the private code shared with residents. Your apartment number is
          never requested.
        </Text>
        <TextInput
          autoCapitalize="characters"
          autoCorrect={false}
          onChangeText={setInviteCode}
          placeholder="Invite code"
          placeholderTextColor="#9AA7A1"
          style={styles.input}
          value={inviteCode}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>First name</Text>
        <Controller
          control={form.control}
          name="firstName"
          render={({ field: { onBlur, onChange, value } }) => (
            <TextInput
              autoCapitalize="words"
              autoComplete="given-name"
              onBlur={onBlur}
              onChangeText={onChange}
              placeholder="What should neighbors call you?"
              placeholderTextColor="#9AA7A1"
              style={styles.input}
              value={value}
            />
          )}
        />
        {form.formState.errors.firstName?.message && (
          <Text style={styles.errorText}>
            {form.formState.errors.firstName.message}
          </Text>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionTop}>
          <Text style={styles.sectionTitle}>Things you enjoy</Text>
          <Text style={styles.counter}>{interests?.length ?? 0}/8</Text>
        </View>
        <Text style={styles.helper}>
          Pick at least two. We only use shared totals for planning.
        </Text>
        <View style={styles.chipWrap}>
          {interestOptions.map((interest) => (
            <Tag
              key={interest}
              selected={interests?.includes(interest)}
              onPress={() => toggleInterest(interest)}
            >
              {interest.replace("-", " ")}
            </Tag>
          ))}
        </View>
        {form.formState.errors.interests?.message && (
          <Text style={styles.errorText}>
            {form.formState.errors.interests.message}
          </Text>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          Accessibility that helps you join in
        </Text>
        <Text style={styles.helper}>
          This stays private. The planner only gets a group count when at least
          three neighbors share a need.
        </Text>
        <View style={styles.chipWrap}>
          {(
            [
              ["step-free", "Step-free access"],
              ["low-sensory", "Quieter setting"],
              ["hearing-support", "Hearing support"],
              ["nearby-restroom", "Nearby restroom"],
            ] as const
          ).map(([need, label]) => (
            <Tag
              key={need}
              selected={accessibilityNeeds?.includes(need)}
              onPress={() => toggleAccessibility(need)}
            >
              {label}
            </Tag>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>When are you usually free?</Text>
        <Text style={styles.helper}>
          Choose the days that tend to work for you.
        </Text>
        <View style={styles.weekRow}>
          {weekdays.map((day, weekday) => {
            const selected = availability?.some(
              (window) => window.weekday === weekday,
            );
            return (
              <Tag
                key={day}
                selected={selected}
                onPress={() => toggleWeekday(weekday)}
              >
                {day}
              </Tag>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>How do you like to socialize?</Text>
        <Controller
          control={form.control}
          name="socialStyle"
          render={({ field: { onChange, value } }) => (
            <View style={styles.styleGrid}>
              {socialStyles.map(([key, label]) => (
                <Tag
                  key={key}
                  selected={value === key}
                  onPress={() => onChange(key)}
                >
                  {label}
                </Tag>
              ))}
            </View>
          )}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Comfortable meetup size</Text>
        <Text style={styles.helper}>
          We use the group median to set a reasonable RSVP cap.
        </Text>
        <View style={styles.chipWrap}>
          {[4, 6, 8, 10, 12, 15].map((size) => (
            <Tag
              key={size}
              selected={maxGroupSize === size}
              onPress={() =>
                form.setValue("maxGroupSize", size, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
            >
              Up to {size}
            </Tag>
          ))}
        </View>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Comfortable walking time</Text>
        <Text style={styles.helper}>
          Nearby venues must fit every opted-in neighbor’s range.
        </Text>
        <View style={styles.chipWrap}>
          {[5, 10, 15, 20, 30].map((minutes) => (
            <Tag
              key={minutes}
              selected={maxWalkMinutes === minutes}
              onPress={() =>
                form.setValue("maxWalkMinutes", minutes, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
            >
              {minutes} min
            </Tag>
          ))}
        </View>
      </View>

      <View style={styles.settingCard}>
        <View style={styles.settingCopy}>
          <Text style={styles.settingTitle}>
            Include me in meetup suggestions
          </Text>
          <Text style={styles.helper}>
            You can change this any time. The coordinator sees group totals, not
            your name or email.
          </Text>
        </View>
        <Controller
          control={form.control}
          name="optedInToPlanning"
          render={({ field: { onChange, value } }) => (
            <Switch
              accessibilityLabel="Include me in meetup suggestions"
              onValueChange={onChange}
              value={value}
              trackColor={{ false: "#D8E0DB", true: "#A9D0BE" }}
              thumbColor={value ? colors.green : "#F8FAF8"}
            />
          )}
        />
      </View>
      {optedIn && (
        <View style={styles.privacyNote}>
          <LockKeyhole color={colors.green} size={17} />
          <Text style={styles.privacyText}>
            Your exact home location and personal profile never go to the event
            planner.
          </Text>
        </View>
      )}

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: adultConfirmed }}
        onPress={() => setAdultConfirmed((current) => !current)}
        style={styles.adultRow}
      >
        <View
          style={[styles.checkbox, adultConfirmed && styles.checkboxSelected]}
        >
          {adultConfirmed && (
            <Check color={colors.white} size={14} strokeWidth={3} />
          )}
        </View>
        <Text style={styles.adultText}>I confirm I’m 18 or older.</Text>
      </Pressable>

      {error && <InlineNotice error>{error}</InlineNotice>}
      <Button onPress={() => void submit()} loading={busy}>
        Save my neighborhood
      </Button>
      <View style={styles.footer}>
        <Text style={styles.footerText}>You can edit these choices later.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progressRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  progressTrack: {
    height: 5,
    backgroundColor: "#E1E9E3",
    borderRadius: 5,
    flex: 1,
  },
  progressFill: {
    width: "42%",
    height: 5,
    borderRadius: 5,
    backgroundColor: colors.green,
  },
  progressLabel: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  section: {
    gap: 9,
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  sectionTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: "700" },
  helper: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  counter: { color: colors.green, fontSize: 12, fontWeight: "700" },
  input: {
    height: 48,
    borderRadius: 14,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.line,
    color: colors.ink,
    fontSize: 14,
    backgroundColor: "#FBFCFA",
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  weekRow: { flexDirection: "row", justifyContent: "space-between", gap: 5 },
  styleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  settingCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  settingCopy: { flex: 1, gap: 5 },
  settingTitle: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  privacyNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: colors.mintSoft,
    padding: 13,
    borderRadius: 15,
  },
  privacyText: {
    color: colors.greenDark,
    fontSize: 12,
    lineHeight: 18,
    flex: 1,
  },
  adultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  checkbox: {
    width: 21,
    height: 21,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "#B8C6BF",
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  adultText: { color: colors.ink, fontSize: 13, fontWeight: "600" },
  errorText: { color: colors.danger, fontSize: 12 },
  footer: { alignItems: "center", paddingBottom: spacing.md },
  footerText: { color: colors.muted, fontSize: 12 },
});
