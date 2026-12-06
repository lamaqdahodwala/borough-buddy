import { useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';

import type { MeetupProposal, RsvpDecision } from '@/api/contracts';
import { userMessageFor } from '@/api/errors';
import { useHomeFeed, useMe, useRespondToMeetup } from '@/api/queries';
import {
  AppText,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  MeetupCard,
  Screen,
  SectionHeader,
} from '@/components';
import { routes } from '@/navigation/routes';
import { colors, spacing } from '@/theme/tokens';

export default function HomeScreen() {
  const router = useRouter();
  const me = useMe();
  const feed = useHomeFeed();
  const respond = useRespondToMeetup();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await feed.refetch();
    setRefreshing(false);
  };

  // RSVPs change only from these explicit taps; nothing on Home responds automatically.
  const respondTo = (meetupId: string, decision: RsvpDecision) =>
    respond.mutate({ meetupId, decision });

  const renderMeetup = (meetup: MeetupProposal, actionable: boolean) => {
    const saving = respond.isPending && respond.variables?.meetupId === meetup.id;
    const failed = respond.isError && respond.variables?.meetupId === meetup.id;
    return (
      <MeetupCard
        key={meetup.id}
        meetup={meetup}
        onOpenDetails={() => router.push(routes.event(meetup.id))}
        onOpenVenue={() => router.push(routes.venue(meetup.venue.id))}
        onAccept={actionable ? () => respondTo(meetup.id, 'accepted') : undefined}
        onDecline={actionable ? () => respondTo(meetup.id, 'declined') : undefined}
        respondingDecision={saving ? (respond.variables?.decision ?? null) : null}
        actionsDisabled={respond.isPending}
        errorMessage={failed ? userMessageFor(respond.error) : undefined}
        testID={`meetup-${meetup.id}`}
      />
    );
  };

  const data = feed.data;
  const invitesPaused = me.data?.meetupInviteConsent === false;
  const ready = data?.matchPoolStatus === 'ready';
  const nothingToShow =
    ready &&
    data.pendingInvitations.length === 0 &&
    data.upcomingMeetups.length === 0 &&
    data.followUpSuggestions.length === 0;

  return (
    <Screen
      testID="home-screen"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <AppText variant="title" accessibilityRole="header">
            {me.data?.firstName ? `Hi, ${me.data.firstName}` : 'Hi, neighbor'}
          </AppText>
          <AppText variant="caption" tone="muted">
            East Village pilot · free public places only
          </AppText>
        </View>
        <Button
          label="Notifications"
          variant="ghost"
          size="sm"
          onPress={() => router.push(routes.notifications)}
          testID="open-notifications"
        />
      </View>

      {feed.isPending ? <LoadingState message="Loading your neighborhood…" /> : null}

      {feed.isError ? (
        <ErrorState
          title={data ? 'Couldn’t refresh' : 'Couldn’t load your meetups'}
          message={userMessageFor(feed.error)}
          onRetry={() => feed.refetch()}
          testID="home-error"
        />
      ) : null}

      {invitesPaused ? (
        <EmptyState
          testID="feed-paused"
          title="Invitations are paused"
          message="You turned off meetup invitations, so we won’t invite you to meetups. You can turn them back on in Profile."
          actionLabel="Go to Profile"
          onAction={() => router.push(routes.profile)}
        />
      ) : null}

      {!invitesPaused && data?.matchPoolStatus === 'not_enough_nearby' ? (
        <EmptyState
          testID="feed-empty"
          title="Not enough people nearby yet"
          message="We only form groups from real neighbors who opted in. We’ll let you know as soon as a group forms near you."
        />
      ) : null}

      {nothingToShow ? (
        <EmptyState
          testID="feed-caught-up"
          title="You’re all caught up"
          message="No invitations right now. We’ll let you know when your group has a new meetup."
        />
      ) : null}

      {ready && data.pendingInvitations.length > 0 ? (
        <View style={styles.section} testID="section-pending">
          <SectionHeader title="Invitations" subtitle="Nothing is booked until you accept." />
          {data.pendingInvitations.map((m) => renderMeetup(m, true))}
        </View>
      ) : null}

      {ready && data.upcomingMeetups.length > 0 ? (
        <View style={styles.section} testID="section-upcoming">
          <SectionHeader title="Upcoming" subtitle="Meetups you’ve said yes to." />
          {data.upcomingMeetups.map((m) => renderMeetup(m, false))}
        </View>
      ) : null}

      {ready && data.followUpSuggestions.length > 0 ? (
        <View style={styles.section} testID="section-follow-up">
          <SectionHeader
            title="Meet again"
            subtitle="Your group clicked. Want to get together again?"
          />
          {data.followUpSuggestions.map((m) => renderMeetup(m, true))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
    gap: spacing.xxs,
  },
  section: {
    gap: spacing.md,
  },
});
