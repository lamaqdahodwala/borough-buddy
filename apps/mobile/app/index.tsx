import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  AvatarStack,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  FeaturePlaceholder,
  LoadingState,
  Screen,
  SectionHeader,
  SwitchRow,
  TextField,
} from '@/components';
import { indoorOutdoorLabels, neighborhoodAreaLabels } from '@/api/contracts';
import { userMessageFor } from '@/api/errors';
import { useDevSettings, useHomeFeed, useMe, useUpdateDevSettings } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import { env } from '@/config/env';
import { spacing } from '@/theme/tokens';
import { formatMeetupRange } from '@/utils/dates';

const sampleInterests = ['Coffee walks', 'Board games', 'Parks & gardens', 'Live music'];

// Temporary Phase 2 panel: verifies session + mock API until Home lands in Phase 4.
function SessionPanel() {
  const { mode, signOut } = useAuth();
  const me = useMe();
  const feed = useHomeFeed();
  const devSettings = useDevSettings();
  const updateDev = useUpdateDevSettings();
  const [signingOut, setSigningOut] = useState(false);

  const sections = feed.data
    ? [
        { label: 'Pending invitations', items: feed.data.pendingInvitations },
        { label: 'Upcoming', items: feed.data.upcomingMeetups },
        { label: 'Follow-up suggestions', items: feed.data.followUpSuggestions },
      ]
    : [];

  return (
    <Card testID="session-panel">
      <View style={styles.cardHeader}>
        <AppText variant="heading">
          {me.data ? `Hi, ${me.data.firstName || 'new neighbor'}` : 'Signed in'}
        </AppText>
        {me.data ? (
          <Badge
            label={me.data.onboardingCompleted ? 'Onboarded' : 'Needs onboarding'}
            tone={me.data.onboardingCompleted ? 'success' : 'warning'}
          />
        ) : null}
      </View>
      {me.data?.onboardingCompleted && me.data.area ? (
        <AppText variant="caption" tone="muted" testID="saved-preferences">
          {neighborhoodAreaLabels[me.data.area]} · {me.data.interests.length} interests ·{' '}
          {me.data.availability.length} free slots · groups of {me.data.preferredGroupSize} · up to{' '}
          {me.data.maxWalkMinutes} min walk · {indoorOutdoorLabels[me.data.indoorOutdoor]}
        </AppText>
      ) : null}

      {feed.isLoading ? <LoadingState message="Loading your neighborhood…" /> : null}
      {feed.isError ? (
        <ErrorState message={userMessageFor(feed.error)} onRetry={() => feed.refetch()} />
      ) : null}
      {feed.data?.matchPoolStatus === 'not_enough_nearby' ? (
        <EmptyState
          testID="feed-empty"
          title="Not enough people nearby yet"
          message="We’ll let you know as soon as a group forms near you."
        />
      ) : null}
      {feed.data?.matchPoolStatus === 'ready'
        ? sections.map((section) => (
            <View key={section.label} style={styles.feedSection}>
              <AppText variant="label" tone="muted">
                {section.label} ({section.items.length})
              </AppText>
              {section.items.map((m) => (
                <AppText key={m.id} variant="caption">
                  {m.title} · {m.venue.name} · {formatMeetupRange(m.startsAtIso, m.endsAtIso)} ·{' '}
                  {m.confirmedCount}/{m.groupSizeTarget} going
                </AppText>
              ))}
            </View>
          ))
        : null}

      {mode === 'mock' && devSettings.data ? (
        <>
          <SwitchRow
            label="Preview empty neighborhood"
            description="Mock mode only"
            value={devSettings.data.forceEmptyNearby}
            onValueChange={(value) => updateDev.mutate({ forceEmptyNearby: value })}
            disabled={updateDev.isPending}
            testID="dev-empty-toggle"
          />
          <SwitchRow
            label="Simulate server error"
            description="Mock mode only"
            value={devSettings.data.simulateError}
            onValueChange={(value) => updateDev.mutate({ simulateError: value })}
            disabled={updateDev.isPending}
            testID="dev-error-toggle"
          />
          <Button
            label="Reset demo data"
            variant="secondary"
            size="sm"
            onPress={() => updateDev.mutate({ reset: true })}
            loading={updateDev.isPending}
          />
        </>
      ) : null}

      <Button
        label="Sign out"
        variant="ghost"
        loading={signingOut}
        onPress={async () => {
          setSigningOut(true);
          await signOut();
        }}
        testID="sign-out"
      />
    </Card>
  );
}

// Temporary Phase 1 shell: replaced by the auth/onboarding/tabs gate in later phases.
export default function ComponentShowcase() {
  const [selected, setSelected] = useState<string[]>(['Coffee walks']);
  const [invites, setInvites] = useState(true);
  const [firstName, setFirstName] = useState('');

  const toggle = (interest: string) =>
    setSelected((current) =>
      current.includes(interest) ? current.filter((i) => i !== interest) : [...current, interest],
    );

  return (
    <Screen testID="component-showcase">
      <View style={styles.hero}>
        <Badge label={`API mode: ${env.EXPO_PUBLIC_API_MODE}`} tone="primary" />
        <AppText variant="display">Borough Buddy</AppText>
        <AppText tone="muted">
          Meet a small group of neighbors a short walk away. This screen previews the design system.
        </AppText>
      </View>

      <SessionPanel />

      <SectionHeader title="Buttons" subtitle="Primary, secondary, ghost, danger" />
      <View style={styles.wrap}>
        <Button label="Accept" onPress={() => undefined} />
        <Button label="Decline" variant="secondary" onPress={() => undefined} />
        <Button label="Details" variant="ghost" onPress={() => undefined} />
        <Button label="Delete" variant="danger" size="sm" onPress={() => undefined} />
        <Button label="Saving" loading onPress={() => undefined} />
      </View>

      <SectionHeader title="Badges" />
      <View style={styles.wrap}>
        <Badge label="Park" tone="success" />
        <Badge label="Library" tone="primary" />
        <Badge label="Plaza" tone="accent" />
        <Badge label="Free" />
        <Badge label="Weather watch" tone="warning" />
        <Badge label="Cancelled" tone="danger" />
      </View>

      <SectionHeader title="Interest chips" subtitle={`${selected.length} selected`} />
      <View style={styles.wrap}>
        {sampleInterests.map((interest) => (
          <Chip
            key={interest}
            label={interest}
            selected={selected.includes(interest)}
            onPress={() => toggle(interest)}
          />
        ))}
      </View>

      <SectionHeader title="Card" />
      <Card>
        <View style={styles.cardHeader}>
          <Badge label="Park" tone="success" />
          <AppText variant="caption" tone="subtle">
            ~6 min walk
          </AppText>
        </View>
        <AppText variant="heading">Sunday coffee walk</AppText>
        <AppText tone="muted">Tompkins Square Park · Sun 10:00 AM</AppText>
        <View style={styles.cardHeader}>
          <AvatarStack firstNames={['Maya', 'Devon', 'Priya', 'Lucas', 'Hannah']} />
          <AppText variant="caption" tone="muted">
            3 of 5 going
          </AppText>
        </View>
      </Card>

      <SectionHeader title="Form controls" />
      <Card>
        <TextField
          label="First name"
          placeholder="e.g. Maya"
          value={firstName}
          onChangeText={setFirstName}
          helperText="Only your first name is shown to your group."
        />
        <SwitchRow
          label="Meetup invitations"
          description="We never RSVP on your behalf."
          value={invites}
          onValueChange={setInvites}
        />
      </Card>

      <SectionHeader title="States" />
      <LoadingState message="Finding your neighbors…" />
      <EmptyState
        title="Not enough people nearby yet"
        message="We’ll let you know as soon as a group forms near you."
      />
      <ErrorState onRetry={() => undefined} />
      <FeaturePlaceholder
        title="Event details & RSVP"
        owner="Member 4"
        description="Full event details render here."
        contract={['route: /events/[id]', 'params: { id: string }']}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: spacing.sm,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  feedSection: {
    gap: spacing.xxs,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
