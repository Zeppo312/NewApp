import type { OnboardingStart } from './onboarding-flow';

// Keep memories readable in previously saved preferences, but do not offer it.
export type OnboardingNeed = 'sleep' | 'daily' | 'overview' | 'checklist' | 'memories';
/**
 * Stored as `user_metadata.onboarding_preferences`. Readers only check that it exists.
 * Flow v2 writes `{ version: 1, need }`; the optional fields were written by the longer
 * flow before it and stay typed so older accounts remain readable.
 */
export type OnboardingAnswers = {
  version: 1;
  need: OnboardingNeed;
  challenge?: 'remember' | 'patterns' | 'coordination' | 'overload';
  support?: 'solo' | 'together' | 'later';
  habit?: 'in_moment' | 'quiet_moment' | null;
  wellbeing?: { mood: number | null; energy: number | null };
};
export function getOnboardingNeeds(isBabyBorn: boolean): OnboardingNeed[] {
  return isBabyBorn ? ['sleep', 'daily'] : ['overview', 'checklist'];
}
export function getPersonalizedStart(isBabyBorn: boolean, need: OnboardingNeed | null): OnboardingStart {
  return need && getOnboardingNeeds(isBabyBorn).includes(need) ? need : isBabyBorn ? 'daily' : 'overview';
}
