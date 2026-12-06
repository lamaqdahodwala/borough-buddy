import { useLocalSearchParams } from 'expo-router';

import { FeaturePlaceholder, Screen } from '@/components';
import { singleParam } from '@/navigation/routes';

/**
 * Member 6 — group chat.
 * Route: `/messages/[groupId]`, built with `routes.groupChat(groupId)`; opened from the
 * Groups and Messages tabs.
 * Params: `{ groupId: GroupSummary['id'] }`.
 * Data: `useGroups()` for the group's name and member first names. Group chats only.
 */
export default function GroupChatRoute() {
  const groupId = singleParam(useLocalSearchParams<{ groupId: string }>().groupId);

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="group-chat-placeholder">
      <FeaturePlaceholder
        title="Group chat"
        owner="Member 6"
        description="Messages for one group. No direct messages between strangers."
        contract={[
          'route: /messages/[groupId] · routes.groupChat(groupId)',
          `params: { groupId: "${groupId}" }`,
          'data: useGroups() → GroupSummary (first names only)',
        ]}
      />
    </Screen>
  );
}
