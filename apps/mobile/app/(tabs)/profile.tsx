import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { userMessageFor } from '@/api/errors';
import { useMe } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import { AppText, Button, ErrorState, LoadingState, Screen, SectionHeader } from '@/components';
import { DemoAccountSwitcher } from '@/dev/DemoAccountSwitcher';
import { DemoToolsPanel } from '@/dev/DemoToolsPanel';
import { InvitationSettings } from '@/profile/InvitationSettings';
import {
  AreaSection,
  AvailabilitySection,
  EnvironmentSection,
  GroupSizeSection,
  InterestsSection,
  WalkingDistanceSection,
} from '@/profile/PreferenceSections';
import { PrivacySummary } from '@/profile/PrivacySummary';
import { BlockSomeone, DeleteAccount, ReportIssue } from '@/profile/SafetyControls';
import { spacing } from '@/theme/tokens';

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
          Your preferences are private. Your group sees your first name and shared interests.
        </AppText>
      </View>

      {me.isPending ? <LoadingState message="Loading your profile…" /> : null}
      {me.isError && !profile ? (
        <ErrorState message={userMessageFor(me.error)} onRetry={() => me.refetch()} />
      ) : null}

      {profile ? (
        <Fragment key={profile.id}>
          <View style={styles.section}>
            <SectionHeader
              title="Your preferences"
              subtitle="Used to match you with neighbors and pick nearby places and times."
            />
            <AreaSection profile={profile} />
            <InterestsSection profile={profile} />
            <AvailabilitySection profile={profile} />
            <GroupSizeSection profile={profile} />
            <WalkingDistanceSection profile={profile} />
            <EnvironmentSection profile={profile} />
          </View>

          <View style={styles.section}>
            <SectionHeader title="Invitations & notifications" />
            <InvitationSettings profile={profile} />
          </View>

          <View style={styles.section}>
            <SectionHeader title="Privacy" />
            <PrivacySummary />
          </View>

          <View style={styles.section}>
            <SectionHeader title="Safety" />
            <BlockSomeone />
            <ReportIssue />
            <DeleteAccount />
          </View>
        </Fragment>
      ) : null}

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

      <DemoAccountSwitcher />
      <DemoToolsPanel showRoutePreviews />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xxs,
  },
  section: {
    gap: spacing.md,
  },
});
