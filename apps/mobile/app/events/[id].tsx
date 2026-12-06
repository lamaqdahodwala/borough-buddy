import { useLocalSearchParams } from 'expo-router';

import { FeaturePlaceholder, Screen } from '@/components';
import { singleParam } from '@/navigation/routes';

/**
 * Member 4 — event details & RSVP.
 * Route: `/events/[id]`, built with `routes.event(meetupId)`; opened from Home's MeetupCard.
 * Params: `{ id: MeetupProposal['id'] }`.
 * Data: `useMeetup(id)` → `MeetupProposal`; RSVP via `useRespondToMeetup()`, which also
 * refreshes Home. RSVPs change only on an explicit tap — never accept on the user's behalf.
 */
export default function EventDetailsRoute() {
  const id = singleParam(useLocalSearchParams<{ id: string }>().id);

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="event-details-placeholder">
      <FeaturePlaceholder
        title="Event details & RSVP"
        owner="Member 4"
        description="Full meetup details, icebreakers, attendee first names and RSVP controls."
        contract={[
          'route: /events/[id] · routes.event(id)',
          `params: { id: "${id}" }`,
          'data: useMeetup(id) → MeetupProposal',
          'rsvp: useRespondToMeetup() — explicit tap only',
        ]}
      />
    </Screen>
  );
}
