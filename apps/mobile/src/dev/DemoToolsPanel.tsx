import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MEETUP_IDS } from '@/api/mockData';
import { useDevSettings, useUpdateDevSettings } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import { AppText, Button, Card, SwitchRow } from '@/components';
import { routes } from '@/navigation/routes';
import { spacing } from '@/theme/tokens';

export interface DemoToolsPanelProps {
  /** Links to teammate placeholder routes with no in-app entry yet. Needs a mounted navigator. */
  showRoutePreviews?: boolean;
}

/** Mock mode only: collapsed QA switches for demo rehearsal. Renders nothing in remote mode. */
export function DemoToolsPanel({ showRoutePreviews = false }: DemoToolsPanelProps) {
  const { mode } = useAuth();
  const router = useRouter();
  const devSettings = useDevSettings();
  const updateDev = useUpdateDevSettings();
  const [open, setOpen] = useState(false);

  if (mode !== 'mock') return null;

  if (!open) {
    return (
      <Button
        label="Demo tools"
        variant="ghost"
        size="sm"
        onPress={() => setOpen(true)}
        accessibilityHint="Shows mock-mode switches for demo rehearsal"
        style={styles.toggle}
        testID="demo-tools-open"
      />
    );
  }

  return (
    <Card tone="muted" testID="demo-tools">
      <View style={styles.header}>
        <AppText variant="label" tone="muted">
          Demo tools · mock mode only
        </AppText>
        <Button label="Hide" variant="ghost" size="sm" onPress={() => setOpen(false)} />
      </View>
      {devSettings.data ? (
        <>
          <SwitchRow
            label="Preview empty neighborhood"
            description="Home shows “Not enough people nearby yet”."
            value={devSettings.data.forceEmptyNearby}
            onValueChange={(value) => updateDev.mutate({ forceEmptyNearby: value })}
            disabled={updateDev.isPending}
            testID="dev-empty-toggle"
          />
          <SwitchRow
            label="Simulate server error"
            description="Every data request fails until this is off."
            value={devSettings.data.simulateError}
            onValueChange={(value) => updateDev.mutate({ simulateError: value })}
            disabled={updateDev.isPending}
            testID="dev-error-toggle"
          />
        </>
      ) : null}
      <Button
        label="Reset demo data"
        variant="secondary"
        size="sm"
        onPress={() => updateDev.mutate({ reset: true })}
        loading={updateDev.isPending}
        accessibilityHint="Re-seeds meetups and RSVPs; accounts created during the demo are removed"
        testID="dev-reset"
      />
      {showRoutePreviews ? (
        <View style={styles.links}>
          <AppText variant="label" tone="muted">
            Placeholder routes without an in-app entry yet
          </AppText>
          <Button
            label="Feedback for the book swap"
            variant="ghost"
            size="sm"
            onPress={() => router.push(routes.feedback(MEETUP_IDS.firstBookSwap))}
            style={styles.toggle}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  toggle: {
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  links: {
    gap: spacing.xs,
  },
});
