import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';

import { mockDevTools } from '@/api/mockClient';
import { MEETUP_IDS, userIdFor } from '@/api/mockData';
import { renderApp, resetMockBackend, signInDemo } from '@/testing/renderApp';

const maya = userIdFor('maya');

beforeEach(resetMockBackend);

describe('Home screen', () => {
  it('moves an invitation to Upcoming only after Accept is tapped', async () => {
    const { api } = await signInDemo(maya);
    await renderApp('/');

    const pending = await screen.findByTestId('section-pending');
    expect(within(pending).getByText('Sunday morning coffee walk')).toBeOnTheScreen();
    expect((await api.getMeetupById(MEETUP_IDS.coffeeWalk)).userRsvpStatus).toBe('pending');

    await fireEvent.press(screen.getByTestId(`meetup-${MEETUP_IDS.coffeeWalk}-accept`));

    await waitFor(() => expect(screen.queryByTestId('section-pending')).toBeNull());
    const upcoming = screen.getByTestId('section-upcoming');
    expect(within(upcoming).getByText('Sunday morning coffee walk')).toBeOnTheScreen();
    expect((await api.getMeetupById(MEETUP_IDS.coffeeWalk)).userRsvpStatus).toBe('accepted');
  });

  it('removes a follow-up suggestion after Decline is tapped', async () => {
    const { api } = await signInDemo(maya);
    await renderApp('/');

    const followUp = await screen.findByTestId('section-follow-up');
    expect(within(followUp).getByText('Round two: Sunday morning in the garden')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId(`meetup-${MEETUP_IDS.gardenFollowUp}-decline`));

    await waitFor(() => expect(screen.queryByTestId('section-follow-up')).toBeNull());
    expect((await api.getMeetupById(MEETUP_IDS.gardenFollowUp)).userRsvpStatus).toBe('declined');
    expect(screen.getByTestId('section-pending')).toBeOnTheScreen();
  });

  it('shows “Not enough people nearby yet” instead of made-up matches', async () => {
    await signInDemo(maya);
    await mockDevTools.setForceEmptyNearby(true);
    await renderApp('/');

    expect(await screen.findByText('Not enough people nearby yet')).toBeOnTheScreen();
    expect(screen.queryByTestId('section-pending')).toBeNull();
    expect(screen.queryByTestId('section-upcoming')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it('says invitations are paused when the user turned them off', async () => {
    const { api } = await signInDemo(maya);
    await api.updateProfile({ meetupInviteConsent: false });
    await renderApp('/');

    expect(await screen.findByText('Invitations are paused')).toBeOnTheScreen();
    expect(screen.queryByText('Not enough people nearby yet')).toBeNull();
    expect(screen.queryByTestId('section-pending')).toBeNull();
  });
});
