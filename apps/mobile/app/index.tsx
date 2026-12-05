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
import { env } from '@/config/env';
import { spacing } from '@/theme/tokens';

const sampleInterests = ['Coffee walks', 'Board games', 'Parks & gardens', 'Live music'];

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
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
