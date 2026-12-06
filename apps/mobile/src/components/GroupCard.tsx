import { StyleSheet, View } from 'react-native';

import { interestLabels, type GroupSummary } from '@/api/contracts';
import { AppText } from '@/components/AppText';
import { AvatarStack } from '@/components/AvatarStack';
import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import { spacing } from '@/theme/tokens';

export interface GroupCardProps {
  group: GroupSummary;
  onPress?: () => void;
  testID?: string;
}

/** Shows first-name initials and shared interests only. */
export function GroupCard({ group, onPress, testID }: GroupCardProps) {
  const meetups = group.meetupsCompletedCount;

  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${group.name}, ${group.members.length} members${
        group.hasUnreadMessages ? ', new messages' : ''
      }`}
      testID={testID}
    >
      <View style={styles.row}>
        <AppText variant="heading" style={styles.name}>
          {group.name}
        </AppText>
        {group.hasUnreadMessages ? <Badge label="New messages" tone="accent" /> : null}
      </View>
      <View style={styles.row}>
        <AvatarStack firstNames={group.members.map((m) => m.firstName)} max={6} />
        <AppText variant="caption" tone="muted">
          {meetups === 0
            ? 'No meetups yet'
            : `${meetups} ${meetups === 1 ? 'meetup' : 'meetups'} together`}
        </AppText>
      </View>
      {group.sharedInterests.length > 0 ? (
        <View style={styles.interests}>
          {group.sharedInterests.map((interest) => (
            <Badge key={interest} label={interestLabels[interest]} tone="primary" />
          ))}
        </View>
      ) : null}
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
  name: {
    flexShrink: 1,
  },
  interests: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
});
