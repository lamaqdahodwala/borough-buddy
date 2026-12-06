import { useLocalSearchParams } from 'expo-router';

import { FeaturePlaceholder, Screen } from '@/components';
import { singleParam } from '@/navigation/routes';

/**
 * Member 6 — private post-meetup feedback.
 * Route: `/feedback/[eventId]`, built with `routes.feedback(meetupId)`. Intended entry: a
 * feedback-request notification after a completed meetup (mock mode: Profile → Demo tools).
 * Params: `{ eventId: MeetupProposal['id'] }`.
 * Feedback is private: never shown to other members or sent to an AI model.
 */
export default function FeedbackRoute() {
  const eventId = singleParam(useLocalSearchParams<{ eventId: string }>().eventId);

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="feedback-placeholder">
      <FeaturePlaceholder
        title="Meetup feedback"
        owner="Member 6"
        description="Private feedback after a meetup, and whether you’d meet this group again."
        contract={[
          'route: /feedback/[eventId] · routes.feedback(eventId)',
          `params: { eventId: "${eventId}" }`,
          'data: useMeetup(eventId) → MeetupProposal (status: completed)',
        ]}
      />
    </Screen>
  );
}
