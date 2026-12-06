import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { indoorOutdoorLabels, interestLabels, neighborhoodAreaLabels } from '@/api/contracts';
import { useMe } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import { AppText, Button, Card, FeaturePlaceholder, Screen } from '@/components';
import { DemoToolsPanel } from '@/dev/DemoToolsPanel';
import { spacing } from '@/theme/tokens';

// Phase 4 shell: read-only summary, sign out and demo tools. Editing lands in Phase 5.
export default function ProfileScreen() {
  const { signOut } = useAuth();
  const me = useMe();
  const [signingOut, setSigningOut] = useState(false);
  const profile = me.data;

  return (
    <Screen testID="profile-screen">
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          {profile?.firstName || 'Profile'}
        </AppText>
        <AppText variant="caption" tone="muted">
          Only you can see these details. Your group sees your first name and shared interests.
        </AppText>
      </View>

      {profile?.area ? (
        <Card testID="saved-preferences">
          <AppText variant="bodyStrong">{neighborhoodAreaLabels[profile.area]}</AppText>
          <AppText variant="caption" tone="muted">
            {profile.interests.map((i) => interestLabels[i]).join(' · ')}
          </AppText>
          <AppText variant="caption" tone="muted">
            {profile.availability.length} free{' '}
            {profile.availability.length === 1 ? 'time' : 'times'} a week · groups of{' '}
            {profile.preferredGroupSize} · up to {profile.maxWalkMinutes} min walk ·{' '}
            {indoorOutdoorLabels[profile.indoorOutdoor]}
          </AppText>
        </Card>
      ) : null}

      <FeaturePlaceholder
        title="Profile, settings & safety"
        owner="Member 1 · Phase 5"
        description="Edit preferences, privacy summary, block, report and delete account."
      />

      <Button
        label="Sign out"
        variant="secondary"
        loading={signingOut}
        onPress={async () => {
          setSigningOut(true);
          await signOut();
        }}
        testID="sign-out"
      />

      <DemoToolsPanel showRoutePreviews />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xxs,
  },
});
