import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { userMessageFor } from '@/api/errors';
import { useGroups } from '@/api/queries';
import {
  AppText,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  FeaturePlaceholder,
  LoadingState,
  Screen,
} from '@/components';
import { routes } from '@/navigation/routes';
import { spacing } from '@/theme/tokens';

/**
 * Messages tab shell. Member 6 owns group chat: replace the placeholder with the chat list.
 * Chats exist per group only (no direct messages between strangers); each row opens
 * `routes.groupChat(group.id)`.
 */
export default function MessagesScreen() {
  const router = useRouter();
  const groups = useGroups();

  return (
    <Screen testID="messages-screen">
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          Messages
        </AppText>
        <AppText variant="caption" tone="muted">
          One chat per group. No direct messages between strangers.
        </AppText>
      </View>

      {groups.isPending ? <LoadingState message="Loading your chats…" /> : null}
      {groups.isError ? (
        <ErrorState message={userMessageFor(groups.error)} onRetry={() => groups.refetch()} />
      ) : null}
      {groups.data?.length === 0 ? (
        <EmptyState
          testID="messages-empty"
          title="No chats yet"
          message="A group chat opens when you join a group."
        />
      ) : null}
      {groups.data?.map((group) => (
        <Card
          key={group.id}
          onPress={() => router.push(routes.groupChat(group.id))}
          accessibilityLabel={`${group.name} chat${group.hasUnreadMessages ? ', new messages' : ''}`}
          testID={`chat-${group.id}`}
        >
          <View style={styles.row}>
            <AppText variant="bodyStrong" style={styles.name}>
              {group.name}
            </AppText>
            {group.hasUnreadMessages ? <Badge label="New" tone="accent" /> : null}
          </View>
        </Card>
      ))}

      <FeaturePlaceholder
        title="Group chat list"
        owner="Member 6"
        description="Latest message previews and unread counts for each group chat."
        contract={[
          'route: /messages (this tab)',
          'data: useGroups() → GroupSummary[] (hasUnreadMessages)',
          'opens: routes.groupChat(groupId)',
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xxs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  name: {
    flexShrink: 1,
  },
});
