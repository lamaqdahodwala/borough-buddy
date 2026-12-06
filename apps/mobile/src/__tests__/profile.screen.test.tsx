import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';

import { mockAuthAdapter } from '@/api/mockClient';
import { userIdFor } from '@/api/mockData';
import { readDb } from '@/api/mockDb';
import { readAccessToken } from '@/auth/tokenStorage';
import {
  onboardedAnswers,
  renderApp,
  resetMockBackend,
  signInDemo,
  signUpNewUser,
  simulateReload,
} from '@/testing/renderApp';

const maya = userIdFor('maya');
const devon = userIdFor('devon');

beforeEach(resetMockBackend);

async function openProfileAs(userId: string) {
  const signedIn = await signInDemo(userId);
  await renderApp('/profile');
  await screen.findByTestId('profile-area-summary');
  return signedIn;
}

describe('Profile editing', () => {
  it('persists edits across a reload', async () => {
    await openProfileAs(maya);

    await fireEvent.press(screen.getByTestId('profile-walk-edit'));
    await fireEvent.press(screen.getByTestId('walk-20'));
    await fireEvent.press(screen.getByTestId('profile-walk-save'));
    await waitFor(() =>
      expect(screen.getByTestId('profile-walk-summary')).toHaveTextContent('Up to 20 min'),
    );

    await fireEvent.press(screen.getByTestId('profile-interests-edit'));
    await fireEvent.press(screen.getByTestId('interest-board_games'));
    await fireEvent.press(screen.getByTestId('profile-interests-save'));
    await waitFor(() =>
      expect(screen.getByTestId('profile-interests-summary')).toHaveTextContent(/Board games/),
    );

    await fireEvent.press(screen.getByTestId('profile-availability-edit'));
    await fireEvent.press(screen.getByTestId('slot-mon-evening'));
    await fireEvent.press(screen.getByTestId('profile-availability-save'));
    await waitFor(() =>
      expect(screen.getByTestId('profile-availability-summary')).toHaveTextContent(
        /Monday evening/,
      ),
    );

    await fireEvent.press(screen.getByTestId('profile-area-edit'));
    await fireEvent.press(screen.getByTestId('area-cooper_square'));
    await fireEvent.press(screen.getByTestId('profile-area-save'));
    await waitFor(() =>
      expect(screen.getByTestId('profile-area-summary')).toHaveTextContent('Cooper Square'),
    );

    await simulateReload();
    await renderApp('/profile');

    expect(await screen.findByTestId('profile-walk-summary')).toHaveTextContent('Up to 20 min');
    expect(screen.getByTestId('profile-interests-summary')).toHaveTextContent(/Board games/);
    expect(screen.getByTestId('profile-availability-summary')).toHaveTextContent(/Monday evening/);
    expect(screen.getByTestId('profile-area-summary')).toHaveTextContent('Cooper Square');
  }, 20_000);

  it('uses the onboarding rules and does not save invalid edits', async () => {
    const { api } = await openProfileAs(maya);
    const before = (await api.getMe()).interests;

    await fireEvent.press(screen.getByTestId('profile-interests-edit'));
    for (const interest of before.slice(1)) {
      await fireEvent.press(screen.getByTestId(`interest-${interest}`));
    }
    await fireEvent.press(screen.getByTestId('profile-interests-save'));
    expect(await screen.findByText('Pick at least 2 interests.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('profile-interests-cancel'));
    expect((await api.getMe()).interests).toEqual(before);
  });

  it('pauses invitations, persists it, and Home says so', async () => {
    const { api } = await openProfileAs(maya);

    await fireEvent(screen.getByTestId('profile-invite-consent'), 'valueChange', false);
    await waitFor(async () => expect((await api.getMe()).meetupInviteConsent).toBe(false));

    await simulateReload();
    await renderApp('/profile');
    expect(await screen.findByTestId('profile-invite-consent')).toHaveProp('value', false);

    await simulateReload();
    await renderApp('/');
    expect(await screen.findByText('Invitations are paused')).toBeOnTheScreen();
  });

  it('never shows other residents’ area or free times', async () => {
    await openProfileAs(maya);
    await fireEvent.press(screen.getByTestId('safety-block-open'));
    const devonRow = await screen.findByTestId(`block-${devon}`);
    expect(within(devonRow).getByText('Devon')).toBeOnTheScreen();

    // Devon lives "Around Tompkins Square" and is free Thursday evenings; Maya is neither.
    expect(screen.queryByText(/Around Tompkins Square/)).toBeNull();
    expect(screen.queryByText(/Thursday evening/)).toBeNull();
    expect(screen.queryByText(/demo\.boroughbuddy\.test/)).toBeNull();
    expect(screen.queryByTestId(`block-${maya}`)).toBeNull();
    expect(screen.getByTestId('privacy-summary')).toBeOnTheScreen();
  });
});

describe('Safety actions', () => {
  it('blocks a group member by first name after confirming', async () => {
    await openProfileAs(maya);
    await fireEvent.press(screen.getByTestId('safety-block-open'));
    await fireEvent.press(await screen.findByTestId(`block-${devon}-start`));
    await fireEvent.press(screen.getByTestId(`block-${devon}-confirm`));

    expect(await screen.findByText('Devon is blocked')).toBeOnTheScreen();
    expect(screen.getAllByText(/Reference: ref_/).length).toBeGreaterThan(0);
    expect((await readDb()).residents[maya]?.blockedUserIds).toEqual([devon]);
  });

  it('validates and sends a report', async () => {
    await openProfileAs(maya);
    await fireEvent.press(screen.getByTestId('safety-report-open'));
    await fireEvent.press(screen.getByTestId('report-submit'));
    expect(await screen.findByText('Pick what this is about.')).toBeOnTheScreen();
    expect(screen.getByText('Tell us a little about what happened.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('report-category-venue_problem'));
    await fireEvent.changeText(screen.getByTestId('report-details'), 'The garden gate was locked.');
    await fireEvent.press(screen.getByTestId('report-submit'));

    expect(await screen.findByText('Thanks — we received your report')).toBeOnTheScreen();
    expect((await readDb()).safetyActions.map((a) => a.type)).toEqual(['report_issue']);
  });

  it('confirms a deletion request and keeps the user signed in', async () => {
    const { session } = await openProfileAs(maya);
    await fireEvent.press(screen.getByTestId('safety-delete-open'));
    expect(screen.getByTestId('delete-dialog')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('delete-cancel'));
    expect((await readDb()).safetyActions).toEqual([]);

    await fireEvent.press(screen.getByTestId('safety-delete-open'));
    await fireEvent.press(screen.getByTestId('delete-confirm'));
    expect(
      (await screen.findAllByText('We received your deletion request')).length,
    ).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId('delete-close'));

    expect(screen.getByTestId('profile-screen')).toBeOnTheScreen();
    expect(await mockAuthAdapter.restoreSession(session.accessToken)).toEqual(session);
    expect((await readDb()).safetyActions.map((a) => a.type)).toEqual(['request_account_deletion']);
    expect((await readDb()).residents[maya]).toBeDefined();
  });
});

describe('Demo tools on Profile', () => {
  it('switches to another demo resident', async () => {
    await openProfileAs(maya);
    await fireEvent.press(screen.getByTestId(`switch-to-${devon}`));
    expect(await screen.findByText(/^(Hi, )?Devon$/)).toBeOnTheScreen();
    expect(screen.queryByText(/^(Hi, )?Maya$/)).toBeNull();
  });

  it('signs a non-demo user out after Reset demo data removes their account', async () => {
    const { api } = await signUpNewUser('temp.neighbor@example.com');
    await api.updateProfile(onboardedAnswers);
    await renderApp('/profile');
    await screen.findByTestId('profile-area-summary');

    await fireEvent.press(screen.getByTestId('demo-tools-open'));
    await fireEvent.press(screen.getByTestId('dev-reset'));

    expect(await screen.findByTestId('sign-in-screen')).toBeOnTheScreen();
    expect(screen.getByTestId('session-expired')).toBeOnTheScreen();
    expect(await readAccessToken()).toBeNull();
  });

  it('keeps a demo resident signed in after Reset demo data', async () => {
    await openProfileAs(maya);
    await fireEvent.press(screen.getByTestId('demo-tools-open'));
    await fireEvent.press(screen.getByTestId('dev-reset'));
    await waitFor(() => expect(screen.getByTestId('dev-reset')).toBeEnabled());
    expect(screen.queryByTestId('sign-in-screen')).toBeNull();
    expect(screen.getByTestId('profile-screen')).toBeOnTheScreen();
  });
});
