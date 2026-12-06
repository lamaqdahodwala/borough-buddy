import { useLocalSearchParams } from 'expo-router';

import { FeaturePlaceholder, Screen } from '@/components';
import { singleParam } from '@/navigation/routes';

/**
 * Member 5 — venue details.
 * Route: `/venues/[id]`, built with `routes.venue(venueId)`; opened from a MeetupCard's venue line.
 * Params: `{ id: PublicVenueSummary['id'] }`.
 * Data: `useVenue(id)` → `PublicVenueSummary` (public venue info only; show "Free", never prices).
 */
export default function VenueDetailsRoute() {
  const id = singleParam(useLocalSearchParams<{ id: string }>().id);

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="venue-details-placeholder">
      <FeaturePlaceholder
        title="Venue details"
        owner="Member 5"
        description="Public venue info: type, hours, accessibility and directions."
        contract={[
          'route: /venues/[id] · routes.venue(id)',
          `params: { id: "${id}" }`,
          'data: useVenue(id) → PublicVenueSummary',
        ]}
      />
    </Screen>
  );
}
