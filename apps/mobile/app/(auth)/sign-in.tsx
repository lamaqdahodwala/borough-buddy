import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import { userMessageFor } from '@/api/errors';
import { useDemoAccounts } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import {
  AppText,
  AvatarStack,
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  SectionHeader,
  TextField,
} from '@/components';
import { spacing } from '@/theme/tokens';

const EmailFormSchema = z.object({
  email: z.string().trim().pipe(z.email('Enter a valid email address.')),
  code: z.string().trim().optional(),
});
type EmailForm = z.infer<typeof EmailFormSchema>;

export default function SignInScreen() {
  const { mode, sessionExpired, startEmailSignIn, verifyEmailCode, signInAsDemo } = useAuth();
  const demoAccounts = useDemoAccounts();
  const [codeRequired, setCodeRequired] = useState(false);
  const [pendingDemoId, setPendingDemoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { control, handleSubmit, formState } = useForm<EmailForm>({
    resolver: zodResolver(EmailFormSchema),
    defaultValues: { email: '', code: '' },
  });

  const onEmailSubmit = handleSubmit(async ({ email, code }) => {
    setError(null);
    try {
      if (!codeRequired) {
        const result = await startEmailSignIn(email);
        if (result.codeRequired) {
          setCodeRequired(true);
          return;
        }
      }
      await verifyEmailCode(email, code);
    } catch (e) {
      setError(userMessageFor(e));
    }
  });

  const onDemoPress = async (userId: string) => {
    setError(null);
    setPendingDemoId(userId);
    try {
      await signInAsDemo(userId);
    } catch (e) {
      setError(userMessageFor(e));
      setPendingDemoId(null);
    }
  };

  return (
    <Screen testID="sign-in-screen">
      <View style={styles.hero}>
        <AppText variant="display">Borough Buddy</AppText>
        <AppText tone="muted">
          Meet a small group of neighbors who live a short walk away, at free public places in the
          East Village.
        </AppText>
      </View>

      {sessionExpired && !error ? (
        <Card tone="muted" testID="session-expired">
          <AppText variant="bodyStrong">You’ve been signed out</AppText>
          <AppText variant="caption" tone="muted">
            Your session is no longer valid. Please sign in again.
          </AppText>
        </Card>
      ) : null}

      {error ? (
        <AppText tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}

      <SectionHeader
        title={mode === 'mock' ? 'New neighbor' : 'Sign in or sign up'}
        subtitle={
          codeRequired
            ? 'We emailed you a one-time code.'
            : 'Use your email. We never show it to other people.'
        }
      />
      <Card>
        <Controller
          control={control}
          name="email"
          render={({ field }) => (
            <TextField
              label="Email"
              placeholder="you@example.com"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              editable={!codeRequired}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              errorText={formState.errors.email?.message}
              testID="sign-in-email"
            />
          )}
        />
        {codeRequired ? (
          <Controller
            control={control}
            name="code"
            render={({ field }) => (
              <TextField
                label="One-time code"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                value={field.value ?? ''}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        ) : null}
        <Button
          label={codeRequired ? 'Verify code' : 'Continue with email'}
          onPress={onEmailSubmit}
          loading={formState.isSubmitting}
          fullWidth
          testID="sign-in-submit"
        />
      </Card>

      {mode === 'mock' ? (
        <>
          <SectionHeader
            title="Try a demo resident"
            subtitle="Made-up East Village neighbors for the hackathon demo."
          />
          {demoAccounts.isLoading ? <LoadingState message="Loading demo residents…" /> : null}
          {demoAccounts.isError ? <ErrorState onRetry={() => demoAccounts.refetch()} /> : null}
          {demoAccounts.data?.map((account) => (
            <Card
              key={account.userId}
              onPress={pendingDemoId ? undefined : () => onDemoPress(account.userId)}
              accessibilityLabel={`Sign in as ${account.firstName}`}
              testID={`demo-${account.userId}`}
            >
              <View style={styles.personaRow}>
                <AvatarStack firstNames={[account.firstName]} size={40} />
                <View style={styles.personaText}>
                  <AppText variant="bodyStrong">{account.firstName}</AppText>
                  <AppText variant="caption" tone="muted">
                    {account.tagline}
                  </AppText>
                </View>
                <Badge
                  label={pendingDemoId === account.userId ? 'Signing in…' : 'Demo'}
                  tone="accent"
                />
              </View>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: spacing.sm,
  },
  personaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  personaText: {
    flex: 1,
    gap: spacing.xxs,
  },
});
