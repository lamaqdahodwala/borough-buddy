import { createEmptyProfile } from '@/api/mockData';
import {
  consentStepSchema,
  firstIncompleteStep,
  identityStepSchema,
  interestsStepSchema,
  neighborhoodStepSchema,
  resumeStep,
} from '@/onboarding/steps';

const empty = createEmptyProfile('usr_test');
const answered = {
  ...empty,
  firstName: 'Ana',
  ageEligible22To35: true,
  area: 'st_marks' as const,
  interests: ['board_games' as const, 'photography' as const],
  availability: [{ day: 'sat' as const, block: 'morning' as const }],
};

describe('onboarding step schemas', () => {
  it('requires a first name and the 22–35 confirmation', () => {
    expect(identityStepSchema.safeParse({ firstName: '  ', ageEligible22To35: true }).success).toBe(
      false,
    );
    expect(
      identityStepSchema.safeParse({ firstName: 'Ana', ageEligible22To35: false }).success,
    ).toBe(false);
    expect(
      identityStepSchema.parse({ firstName: ' Ana ', ageEligible22To35: true }).firstName,
    ).toBe('Ana');
  });

  it('requires an area, at least two interests and explicit invite consent', () => {
    expect(neighborhoodStepSchema.safeParse({}).success).toBe(false);
    expect(interestsStepSchema.safeParse({ interests: ['board_games'] }).success).toBe(false);
    expect(
      consentStepSchema.safeParse({ meetupInviteConsent: false, notificationsEnabled: true })
        .success,
    ).toBe(false);
  });
});

describe('onboarding resume', () => {
  it('starts new users at the first step', () => {
    expect(resumeStep(empty, null)).toBe('identity');
    expect(firstIncompleteStep(empty)).toBe('identity');
  });

  it('continues after the last saved step', () => {
    expect(resumeStep(answered, 'availability')).toBe('group-size');
    expect(resumeStep(answered, 'environment')).toBe('consent');
    expect(resumeStep(answered, 'consent')).toBe('consent');
  });

  it('never resumes past a required answer that is missing', () => {
    expect(resumeStep({ ...answered, interests: [] }, 'environment')).toBe('interests');
    expect(firstIncompleteStep(answered)).toBeNull();
  });
});
