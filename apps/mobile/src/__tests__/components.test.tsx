import { fireEvent, render, screen } from '@testing-library/react-native';

import type { MeetupProposal } from '@/api/contracts';
import { VENUES } from '@/api/mockData';
import { AvatarStack, Button, Chip, GroupCard, initialOf, MeetupCard } from '@/components';
import { parseEnv } from '@/config/env';

describe('UI primitives', () => {
  it('Button fires onPress and blocks presses while loading', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<Button label="Accept" onPress={onPress} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<Button label="Accept" onPress={onPress} loading />);
    await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Chip exposes its selected state', async () => {
    await render(<Chip label="Board games" selected onPress={() => undefined} />);
    expect(screen.getByRole('checkbox', { name: 'Board games' })).toBeChecked();
  });

  it('AvatarStack shows initials only and an overflow count', async () => {
    await render(<AvatarStack firstNames={['Maya', 'Devon', 'Priya']} max={2} />);
    expect(screen.getByText('M')).toBeOnTheScreen();
    expect(screen.getByText('D')).toBeOnTheScreen();
    expect(screen.getByText('+1')).toBeOnTheScreen();
    expect(screen.queryByText('Maya')).toBeNull();
    expect(initialOf('  kenji')).toBe('K');
  });
});

const meetup: MeetupProposal = {
  id: 'mtg_1',
  groupId: 'grp_1',
  title: 'Sunday morning coffee walk',
  activitySummary: 'A slow loop around the park.',
  icebreakers: [],
  venue: VENUES[0]!,
  startsAtIso: '2026-12-13T15:00:00Z',
  endsAtIso: '2026-12-13T16:30:00Z',
  timezone: 'America/New_York',
  confirmedCount: 2,
  groupSizeTarget: 5,
  userRsvpStatus: 'pending',
  status: 'proposed',
  isFollowUpOffer: false,
};

describe('MeetupCard', () => {
  it('shows venue type, Free, New York time and attendance with no cost fields', async () => {
    await render(<MeetupCard meetup={meetup} onOpenDetails={() => undefined} />);
    expect(screen.getByText('Park')).toBeOnTheScreen();
    expect(screen.getByText('Free')).toBeOnTheScreen();
    expect(screen.getByText('Sun, Dec 13 · 10:00 – 11:30 AM')).toBeOnTheScreen();
    expect(screen.getByText('2 of 5 going')).toBeOnTheScreen();
    expect(screen.queryByText(/\$|cost|price/i)).toBeNull();
  });

  it('only responds when Accept or Decline is tapped', async () => {
    const onAccept = jest.fn();
    const onDecline = jest.fn();
    const onOpenDetails = jest.fn();
    await render(
      <MeetupCard
        meetup={meetup}
        onOpenDetails={onOpenDetails}
        onAccept={onAccept}
        onDecline={onDecline}
      />,
    );
    expect(onAccept).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'View details' }));
    expect(onOpenDetails).toHaveBeenCalledTimes(1);
    expect(onAccept).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Decline' }));
    expect(onDecline).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it('hides Accept/Decline once the viewer has accepted', async () => {
    await render(
      <MeetupCard
        meetup={{ ...meetup, userRsvpStatus: 'accepted', status: 'confirmed', confirmedCount: 3 }}
        onOpenDetails={() => undefined}
        onAccept={() => undefined}
        onDecline={() => undefined}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(screen.getByText('You’re going')).toBeOnTheScreen();
  });
});

describe('GroupCard', () => {
  it('shows initials and shared interests, not member names', async () => {
    await render(
      <GroupCard
        group={{
          id: 'grp_1',
          name: 'Tompkins Morning Crew',
          members: ['Maya', 'Devon', 'Priya', 'Lucas'].map((firstName, i) => ({
            id: `usr_${i}`,
            firstName,
            sharedInterests: [],
          })),
          sharedInterests: ['coffee_walks'],
          meetupsCompletedCount: 1,
          hasUnreadMessages: true,
        }}
      />,
    );
    expect(screen.getByText('Tompkins Morning Crew')).toBeOnTheScreen();
    expect(screen.getByText('Coffee walks')).toBeOnTheScreen();
    expect(screen.getByText('1 meetup together')).toBeOnTheScreen();
    expect(screen.getByText('New messages')).toBeOnTheScreen();
    expect(screen.queryByText('Maya')).toBeNull();
  });
});

describe('env', () => {
  it('defaults to mock mode', () => {
    expect(parseEnv({})).toEqual({
      EXPO_PUBLIC_API_MODE: 'mock',
      EXPO_PUBLIC_API_URL: undefined,
      EXPO_PUBLIC_DEMO_EMPTY_NEARBY: false,
    });
  });

  it('requires an API URL in remote mode', () => {
    expect(() => parseEnv({ EXPO_PUBLIC_API_MODE: 'remote' })).toThrow(/EXPO_PUBLIC_API_URL/);
    expect(
      parseEnv({ EXPO_PUBLIC_API_MODE: 'remote', EXPO_PUBLIC_API_URL: 'https://api.example.com' })
        .EXPO_PUBLIC_API_URL,
    ).toBe('https://api.example.com');
  });
});
