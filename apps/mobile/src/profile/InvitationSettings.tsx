import type { UpdateProfileInput, UserProfile } from '@/api/contracts';
import { userMessageFor } from '@/api/errors';
import { useUpdateProfile } from '@/api/queries';
import { AppText, Card, SwitchRow } from '@/components';

type SwitchField = 'meetupInviteConsent' | 'notificationsEnabled';

/**
 * Switches save as soon as they're flipped. Not validated with `consentStepSchema`: that schema
 * requires consent to finish onboarding, while here invitations may be paused at any time.
 */
export function InvitationSettings({ profile }: { profile: UserProfile }) {
  const updateProfile = useUpdateProfile();
  const pending: UpdateProfileInput | undefined = updateProfile.isPending
    ? updateProfile.variables
    : undefined;
  const valueOf = (field: SwitchField) => pending?.[field] ?? profile[field];
  const set = (field: SwitchField) => (value: boolean) => updateProfile.mutate({ [field]: value });

  return (
    <Card testID="profile-invitations">
      <SwitchRow
        label="Meetup invitations"
        description={
          valueOf('meetupInviteConsent')
            ? 'We can match you with a small group and send invitations for you to accept or decline. We never accept for you.'
            : 'Paused. We won’t invite you to meetups until you turn this back on.'
        }
        value={valueOf('meetupInviteConsent')}
        onValueChange={set('meetupInviteConsent')}
        disabled={updateProfile.isPending}
        testID="profile-invite-consent"
      />
      <SwitchRow
        label="Notifications"
        description="Tell me when an invitation arrives or plans change."
        value={valueOf('notificationsEnabled')}
        onValueChange={set('notificationsEnabled')}
        disabled={updateProfile.isPending}
        testID="profile-notifications"
      />
      {updateProfile.isError ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert">
          {userMessageFor(updateProfile.error)}
        </AppText>
      ) : null}
    </Card>
  );
}
