import { FeaturePlaceholder, Screen } from '@/components';

/**
 * Member 6 — in-app notifications.
 * Route: `/notifications`, `routes.notifications`; opened from Home's header.
 * Params: none. Each notification links with `routes.event`, `routes.groupChat` or
 * `routes.feedback`. Notifications inform only; they never RSVP on the user's behalf.
 */
export default function NotificationsRoute() {
  return (
    <Screen edges={['left', 'right', 'bottom']} testID="notifications-placeholder">
      <FeaturePlaceholder
        title="Notifications"
        owner="Member 6"
        description="New invitations, plan changes, chat activity and feedback requests."
        contract={[
          'route: /notifications · routes.notifications',
          'params: none',
          'links: routes.event · routes.groupChat · routes.feedback',
        ]}
      />
    </Screen>
  );
}
