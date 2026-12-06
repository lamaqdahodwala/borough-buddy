import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "expo-router";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  ArrowRight,
  Check,
  HeartHandshake,
  Sparkles,
} from "lucide-react-native";
import {
  Button,
  Body,
  Eyebrow,
  InlineNotice,
  Screen,
  Title,
} from "../src/components.js";
import { authClient } from "../src/auth-client.js";
import { useAuthState } from "../src/providers.js";
import { colors, spacing } from "../src/theme.js";

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  firstName: z.string().trim().max(40).optional(),
});
type SignInValues = z.infer<typeof signInSchema>;

export default function WelcomeScreen() {
  const router = useRouter();
  const { refresh } = useAuthState();
  const [codeSent, setCodeSent] = useState(false);
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [otp, setOtp] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", firstName: "" },
  });

  const sendCode = async (values: SignInValues) => {
    if (!adultConfirmed) {
      setError("Borough Buddy is for adults 18 and older.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: values.email,
        type: "sign-in",
      });
      if (result.error) {
        setError(
          result.error.message ?? "We couldn’t send that code. Try again.",
        );
        return;
      }
      setCodeSent(true);
      setNotice("Check your inbox for a six-digit sign-in code.");
    } catch {
      setError(
        "We couldn’t send that code. Check your connection and try again.",
      );
    }
  };

  const verifyCode = async (values: SignInValues) => {
    if (!adultConfirmed) {
      setError("Borough Buddy is for adults 18 and older.");
      return;
    }
    if (otp.length !== 6) {
      setError("Enter the six-digit code from your email.");
      return;
    }
    setError(null);
    try {
      const result = await authClient.signIn.emailOtp({
        email: values.email,
        otp,
        name: values.firstName?.trim() || "Neighbor",
      });
      if (result.error) {
        setError(
          result.error.message ?? "That code didn’t work. Request a new one.",
        );
        return;
      }
      await refresh();
      router.replace("/");
    } catch {
      setError(
        "We couldn’t verify that code. Check your connection and try again.",
      );
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboard}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Screen>
        <View style={styles.brandRow}>
          <View style={styles.brandMark}>
            <HeartHandshake color={colors.white} size={23} strokeWidth={2.2} />
          </View>
          <Text style={styles.brandName}>borough buddy</Text>
        </View>
        <View style={styles.hero}>
          <View style={styles.orbit}>
            <View style={styles.orbitCenter}>
              <HeartHandshake
                color={colors.green}
                size={42}
                strokeWidth={1.8}
              />
            </View>
            <View style={[styles.dot, styles.dotOne]} />
            <View style={[styles.dot, styles.dotTwo]} />
            <View style={[styles.dot, styles.dotThree]} />
            <View style={[styles.orbitSparkle, styles.sparkleOne]}>
              <Sparkles color={colors.coral} size={16} />
            </View>
          </View>
          <Eyebrow>Good people, right around you</Eyebrow>
          <Title style={styles.heroTitle}>
            Make your neighborhood feel a little smaller.
          </Title>
          <Body style={styles.heroBody}>
            Find a few nearby people who like the same things, then meet
            somewhere public and easy to get to.
          </Body>
        </View>

        <View style={styles.promiseCard}>
          <View style={styles.promiseIcon}>
            <Check color={colors.green} size={17} strokeWidth={3} />
          </View>
          <Text style={styles.promiseText}>
            Small, free gatherings. No public home addresses. No pressure to
            organize.
          </Text>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.formTitle}>
            {codeSent ? "Check your email" : "Start with your email"}
          </Text>
          <Text style={styles.formSubtitle}>
            {codeSent
              ? "We sent a code to " +
                (form.getValues("email") || "your inbox") +
                "."
              : "We’ll send a one-time code. No password to remember."}
          </Text>
          {!codeSent && (
            <>
              <Text style={styles.label}>Email address</Text>
              <Controller
                control={form.control}
                name="email"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="email"
                    autoCorrect={false}
                    keyboardType="email-address"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="you@example.com"
                    placeholderTextColor="#9AA7A1"
                    style={styles.input}
                    value={value}
                  />
                )}
              />
              {form.formState.errors.email?.message && (
                <Text style={styles.fieldError}>
                  {form.formState.errors.email.message}
                </Text>
              )}
              <Text style={styles.label}>
                First name <Text style={styles.optional}>(optional)</Text>
              </Text>
              <Controller
                control={form.control}
                name="firstName"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    autoCapitalize="words"
                    autoComplete="given-name"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="What should we call you?"
                    placeholderTextColor="#9AA7A1"
                    style={styles.input}
                    value={value}
                  />
                )}
              />
            </>
          )}
          {codeSent && (
            <>
              <Text style={styles.label}>Six-digit code</Text>
              <TextInput
                autoComplete="one-time-code"
                autoFocus
                keyboardType="number-pad"
                maxLength={6}
                onChangeText={(value) => setOtp(value.replace(/\D/g, ""))}
                placeholder="000000"
                placeholderTextColor="#A3B0AA"
                style={[styles.input, styles.otpInput]}
                value={otp}
              />
            </>
          )}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: adultConfirmed }}
            onPress={() => setAdultConfirmed((value) => !value)}
            style={styles.adultRow}
          >
            <View
              style={[
                styles.checkbox,
                adultConfirmed && styles.checkboxChecked,
              ]}
            >
              {adultConfirmed && (
                <Check color={colors.white} size={14} strokeWidth={3} />
              )}
            </View>
            <Text style={styles.adultText}>I confirm I’m 18 or older.</Text>
          </Pressable>

          {notice && <InlineNotice>{notice}</InlineNotice>}
          {error && <InlineNotice error>{error}</InlineNotice>}
          {codeSent ? (
            <View style={styles.buttonStack}>
              <Button
                onPress={() => void form.handleSubmit(verifyCode)()}
                loading={form.formState.isSubmitting}
                icon={<ArrowRight color={colors.white} size={18} />}
              >
                Verify and continue
              </Button>
              <Pressable
                onPress={() => void form.handleSubmit(sendCode)()}
                style={styles.textButton}
              >
                <Text style={styles.textButtonLabel}>Send a new code</Text>
              </Pressable>
            </View>
          ) : (
            <Button
              onPress={() => void form.handleSubmit(sendCode)()}
              loading={form.formState.isSubmitting}
              icon={<ArrowRight color={colors.white} size={18} />}
            >
              Send my sign-in code
            </Button>
          )}
          <Text style={styles.legalText}>
            Your home address stays private. We only show public meetup places.
          </Text>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 2,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 13,
    backgroundColor: colors.green,
    alignItems: "center",
    justifyContent: "center",
  },
  brandName: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  hero: { alignItems: "center", paddingTop: 4, gap: 11 },
  orbit: {
    width: 152,
    height: 152,
    borderRadius: 76,
    backgroundColor: "#E3F0E8",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  orbitCenter: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CFE4D8",
  },
  dot: {
    position: "absolute",
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: colors.coral,
  },
  dotOne: { top: 17, left: 44 },
  dotTwo: { right: 18, bottom: 48, backgroundColor: colors.green },
  dotThree: {
    left: 20,
    bottom: 43,
    width: 9,
    height: 9,
    backgroundColor: "#E6B449",
  },
  orbitSparkle: {
    position: "absolute",
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 6,
  },
  sparkleOne: { top: 22, right: 23 },
  heroTitle: { textAlign: "center", maxWidth: 360 },
  heroBody: { textAlign: "center", maxWidth: 340 },
  promiseCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.mintSoft,
    borderRadius: 17,
    padding: 14,
    marginTop: 2,
  },
  promiseIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  promiseText: {
    color: colors.greenDark,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 19,
    flex: 1,
  },
  formCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    gap: 11,
    marginTop: 4,
  },
  formTitle: { color: colors.ink, fontSize: 20, fontWeight: "700" },
  formSubtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: -5,
    marginBottom: 2,
  },
  label: { color: colors.ink, fontSize: 13, fontWeight: "700", marginTop: 3 },
  optional: { color: colors.muted, fontWeight: "500" },
  input: {
    height: 51,
    borderRadius: 15,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#FBFCFA",
    color: colors.ink,
    fontSize: 15,
  },
  otpInput: {
    fontSize: 24,
    fontWeight: "700",
    textAlign: "center",
    letterSpacing: 8,
  },
  fieldError: { color: colors.danger, fontSize: 12 },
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
  checkboxChecked: { backgroundColor: colors.green, borderColor: colors.green },
  adultText: { color: colors.ink, fontSize: 13, fontWeight: "600" },
  buttonStack: { gap: 6 },
  textButton: { alignItems: "center", paddingVertical: 8 },
  textButtonLabel: { color: colors.green, fontSize: 13, fontWeight: "700" },
  legalText: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
  },
});
