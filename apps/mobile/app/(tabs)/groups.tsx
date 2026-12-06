import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { userMessageFor } from '@/api/errors';
import { useGroups } from '@/api/queries';
import {
  AppText,
  EmptyState,
  ErrorState,
  FeaturePlaceholder,
  GroupCard,
  LoadingState,
  Screen,
} from '@/components';
import { routes } from '@/navigation/routes';
import { spacing } from '@/theme/tokens';

/**
 * Groups tab shell (Member 1) with a plug-in slot for Member 3's matching UI.
 * The list comes from `useGroups()`; tapping a group opens `routes.groupChat(group.id)`.
 */
export default function GroupsScreen() {
  const router = useRouter();
  const groups = useGroups();

  return (
    <Screen testID="groups-screen">
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          Your groups
        </AppText>
        <AppText variant="caption" tone="muted">
          Small groups of 4–6 neighbors. Members see first names and shared interests only.
        </AppText>
      </View>

      {groups.isPending ? <LoadingState message="Loading your groups…" /> : null}
      {groups.isError ? (
        <ErrorState message={userMessageFor(groups.error)} onRetry={() => groups.refetch()} />
      ) : null}
      {groups.data?.length === 0 ? (
        <EmptyState
          testID="groups-empty"
          title="No group yet"
          message="Once enough neighbors near you opt in, we’ll suggest a small group. You’ll always choose whether to join a meetup."
        />
      ) : null}
      {groups.data?.map((group) => (
        <GroupCard
          key={group.id}
          group={group}
          onPress={() => router.push(routes.groupChat(group.id))}
          testID={`group-${group.id}`}
        />
      ))}

      <FeaturePlaceholder
        title="Matching status"
        owner="Member 3"
        description="How groups form and why you were matched, without showing anyone’s home area, age or schedule."
        contract={[
          'slot: app/(tabs)/groups.tsx, below the group list',
          'data: useGroups() → GroupSummary[]',
          'feed status: useHomeFeed().data.matchPoolStatus',
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xxs,
  },
});
