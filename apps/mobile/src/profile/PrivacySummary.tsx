import { StyleSheet, View } from 'react-native';

import { AppText, Card } from '@/components';
import { spacing } from '@/theme/tokens';

const visibleToGroup = [
  'Your first name',
  'Interests you share with them',
  'Whether you’re going to a group meetup (as a count, like “3 of 5 going”)',
  'The public place and time of your group’s meetups',
];

const neverShown = [
  'Your rough area — and we never collect your address or GPS location',
  'When you’re free',
  'Your age or age confirmation',
  'Your email',
  'Who you’ve blocked or reported',
  'Your feedback after meetups',
];

function List({ items }: { items: string[] }) {
  return (
    <View style={styles.list}>
      {items.map((line) => (
        <View key={line} style={styles.bullet}>
          <AppText tone="muted">•</AppText>
          <AppText variant="caption" tone="muted" style={styles.bulletText}>
            {line}
          </AppText>
        </View>
      ))}
    </View>
  );
}

export function PrivacySummary() {
  return (
    <Card tone="muted" testID="privacy-summary">
      <AppText variant="bodyStrong">What your group can see</AppText>
      <List items={visibleToGroup} />
      <AppText variant="bodyStrong">What no one else can see</AppText>
      <List items={neverShown} />
      <AppText variant="caption" tone="muted">
        You don’t have a public profile, and people outside your groups can’t find or message you.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.xs,
  },
  bullet: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  bulletText: {
    flex: 1,
  },
});
