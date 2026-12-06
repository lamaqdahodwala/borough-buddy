import { Pressable, StyleSheet, View } from 'react-native';

import { venueTypeLabels, type MeetupProposal, type RsvpDecision } from '@/api/contracts';
import { AppText } from '@/components/AppText';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { spacing } from '@/theme/tokens';
import { formatMeetupRange } from '@/utils/dates';

export interface MeetupCardProps {
  meetup: MeetupProposal;
  onOpenDetails: () => void;
  onOpenVenue?: () => void;
  /** Accept/Decline render only while the viewer's RSVP is pending and both handlers are set. */
  onAccept?: () => void;
  onDecline?: () => void;
  /** Decision currently being saved for this card, if any. */
  respondingDecision?: RsvpDecision | null;
  /** Disables Accept/Decline, e.g. while another card's response is saving. */
  actionsDisabled?: boolean;
  errorMessage?: string;
  testID?: string;
}

// The card itself is not pressable: a pressable container would hide the Accept/Decline
// buttons from screen readers on iOS.
export function MeetupCard({
  meetup,
  onOpenDetails,
  onOpenVenue,
  onAccept,
  onDecline,
  respondingDecision = null,
  actionsDisabled = false,
  errorMessage,
  testID,
}: MeetupCardProps) {
  const { venue } = meetup;
  const canRespond = meetup.userRsvpStatus === 'pending' && onAccept && onDecline;
  const busy = respondingDecision !== null;
  const venueLine = `${venue.name} · ${venue.neighborhoodLabel}`;

  return (
    <Card tone={meetup.isFollowUpOffer ? 'highlight' : 'default'} testID={testID}>
      <View style={styles.row}>
        <View style={styles.badges}>
          {meetup.isFollowUpOffer ? <Badge label="Meet again" tone="accent" /> : null}
          <Badge label={venueTypeLabels[venue.type]} tone="success" />
          <Badge label="Free" />
        </View>
        <AppText variant="caption" tone="subtle">
          ~{venue.approxWalkMinutes} min walk
        </AppText>
      </View>

      <View style={styles.text}>
        <AppText variant="heading">{meetup.title}</AppText>
        <AppText variant="caption" tone="muted">
          {meetup.activitySummary}
        </AppText>
      </View>

      <View style={styles.text}>
        <AppText variant="bodyStrong">
          {formatMeetupRange(meetup.startsAtIso, meetup.endsAtIso)}
        </AppText>
        {onOpenVenue ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Venue: ${venueLine}`}
            onPress={onOpenVenue}
            hitSlop={spacing.sm}
          >
            <AppText tone="primary">{venueLine}</AppText>
          </Pressable>
        ) : (
          <AppText tone="muted">{venueLine}</AppText>
        )}
      </View>

      <View style={styles.row}>
        <AppText variant="caption" tone="muted">
          {meetup.confirmedCount} of {meetup.groupSizeTarget} going
        </AppText>
        {meetup.userRsvpStatus === 'accepted' ? (
          <Badge label="You’re going" tone="primary" />
        ) : meetup.status === 'confirmed' ? (
          <Badge label="Confirmed" tone="success" />
        ) : null}
      </View>

      {canRespond ? (
        <View style={styles.actions}>
          <Button
            label="Accept"
            size="sm"
            onPress={onAccept}
            loading={respondingDecision === 'accepted'}
            disabled={actionsDisabled || busy}
            accessibilityHint={`Accept the invitation to ${meetup.title}`}
            testID={testID ? `${testID}-accept` : undefined}
          />
          <Button
            label="Decline"
            size="sm"
            variant="secondary"
            onPress={onDecline}
            loading={respondingDecision === 'declined'}
            disabled={actionsDisabled || busy}
            accessibilityHint={`Decline the invitation to ${meetup.title}`}
            testID={testID ? `${testID}-decline` : undefined}
          />
        </View>
      ) : null}

      {errorMessage ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert">
          {errorMessage}
        </AppText>
      ) : null}

      <Button
        label="View details"
        variant="ghost"
        size="sm"
        onPress={onOpenDetails}
        accessibilityHint={`Opens details for ${meetup.title}`}
        style={styles.details}
        testID={testID ? `${testID}-details` : undefined}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    flexShrink: 1,
  },
  text: {
    gap: spacing.xxs,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  details: {
    alignSelf: 'flex-start',
    paddingHorizontal: 0,
  },
});
