import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { userMessageFor } from '@/api/errors';
import { useDemoAccounts } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import { AppText, Card, Chip } from '@/components';
import { spacing } from '@/theme/tokens';

/** Mock mode only: jump between the made-up demo residents without signing out. */
export function DemoAccountSwitcher() {
  const { mode, session, signInAsDemo } = useAuth();
  const accounts = useDemoAccounts();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (mode !== 'mock') return null;

  const switchTo = async (userId: string) => {
    setError(null);
    setPendingId(userId);
    try {
      await signInAsDemo(userId);
    } catch (e) {
      setError(userMessageFor(e));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <Card tone="muted" testID="demo-switcher">
      <AppText variant="label" tone="muted">
        Switch demo resident · mock mode only
      </AppText>
      <View style={styles.wrap}>
        {accounts.data?.map((account) => (
          <Chip
            key={account.userId}
            label={pendingId === account.userId ? `${account.firstName}…` : account.firstName}
            accessibilityLabel={`Switch to ${account.firstName}`}
            selected={session?.userId === account.userId}
            disabled={pendingId !== null}
            onPress={
              session?.userId === account.userId ? undefined : () => void switchTo(account.userId)
            }
            testID={`switch-to-${account.userId}`}
          />
        ))}
      </View>
      {accounts.isError ? (
        <AppText variant="caption" tone="danger">
          {userMessageFor(accounts.error)}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
