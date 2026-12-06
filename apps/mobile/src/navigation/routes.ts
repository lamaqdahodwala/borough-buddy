import type { Href } from 'expo-router';

/**
 * Route contract shared with teammates. Screens navigate with these builders instead of
 * hand-written paths so a teammate can rename a file in one place.
 *
 * Owners: tabs + Home (Member 1), groups matching slot (Member 3), event details & RSVP
 * (Member 4), venue details (Member 5), messages / feedback / notifications (Member 6).
 * Params are opaque IDs from the API contracts; never put PII in a route.
 */
export const routes = {
  home: '/',
  groups: '/groups',
  messages: '/messages',
  profile: '/profile',
  notifications: '/notifications',
  /** `MeetupProposal.id` */
  event: (id: string): Href => ({ pathname: '/events/[id]', params: { id } }),
  /** `PublicVenueSummary.id` */
  venue: (id: string): Href => ({ pathname: '/venues/[id]', params: { id } }),
  /** `GroupSummary.id` */
  groupChat: (groupId: string): Href => ({ pathname: '/messages/[groupId]', params: { groupId } }),
  /** `MeetupProposal.id` of a completed meetup the viewer attended */
  feedback: (eventId: string): Href => ({ pathname: '/feedback/[eventId]', params: { eventId } }),
} satisfies Record<string, Href | ((id: string) => Href)>;

/** Expo Router can hand back `string[]` for repeated params; routes here only ever use one. */
export function singleParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}
