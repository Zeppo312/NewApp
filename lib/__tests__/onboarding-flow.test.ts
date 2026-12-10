import {
  getOnboardingChapters,
  getOnboardingDestination,
  getOnboardingPregnancyProgress,
  getOnboardingSteps,
  getNextOnboardingIndex,
  getPreviousOnboardingIndex,
  ONBOARDING_FLOW_VERSION,
} from '../onboarding-flow';
import { getPersonalizedStart } from '../onboarding-personalization';

describe('onboarding flow', () => {
  it('is versioned so funnel data of the shorter flow stays separable', () => {
    expect(ONBOARDING_FLOW_VERSION).toBe('v2');
  });

  it('asks only the questions that change the app, in at most nine steps', () => {
    expect(getOnboardingSteps(false, false)).toEqual([
      'welcome', 'profile', 'babyStatus', 'dates', 'needs', 'productMoment',
    ]);
    // Longest regular path: health consent and the iOS free week.
    expect(getOnboardingSteps(false, false, true, true)).toEqual([
      'welcome', 'profile', 'healthConsent', 'babyStatus', 'dates', 'needs', 'productMoment', 'trial',
    ]);
    // The removed survey and info screens do not come back on any path.
    const paths: [boolean, boolean, boolean, boolean][] = [
      [false, false, false, false], [true, false, false, false], [true, true, false, false],
      [false, false, true, true], [true, false, true, true], [true, true, true, true],
    ];
    for (const [invitation, linked, trial, consent] of paths) {
      const steps: string[] = getOnboardingSteps(invitation, linked, trial, consent);
      expect(steps.length).toBeLessThanOrEqual(9);
      for (const removed of ['firstName', 'role', 'mood', 'energy', 'challenge', 'support', 'sharedValue', 'feedback', 'habit', 'plan']) {
        expect(steps).not.toContain(removed);
      }
    }
  });

  it('uses the same steps for pregnancy and a born baby; only the dates screen adapts', () => {
    // The baby status is answered inside the flow, so the list does not depend on it.
    const steps = getOnboardingSteps(false, false, true, true);
    expect(steps.indexOf('babyStatus') + 1).toBe(steps.indexOf('dates'));
    expect(steps.indexOf('dates') + 1).toBe(steps.indexOf('needs'));
  });

  it('explains the free week right before the paywall only where the store grants it', () => {
    const ios = getOnboardingSteps(false, false, true);
    expect(ios.at(-1)).toBe('trial');
    expect(ios.at(-2)).toBe('productMoment');
    expect(getOnboardingSteps(false, false, false).at(-1)).toBe('productMoment');
    expect(getOnboardingSteps(false, true, true)).not.toContain('trial');
    expect(getOnboardingChapters(ios, ios.indexOf('trial')).active).toBe('start');
  });

  it('asks for the health consent right before the first step with health data', () => {
    const steps = getOnboardingSteps(false, false, false, true);
    expect(steps.slice(0, 4)).toEqual(['welcome', 'profile', 'healthConsent', 'babyStatus']);
    // Redeeming an invitation syncs the due date, so the consent comes before it.
    expect(getOnboardingSteps(true, false, false, true).slice(2, 4)).toEqual(['healthConsent', 'invitation']);
    expect(getOnboardingSteps(true, true, false, true)).toEqual(['welcome', 'profile', 'healthConsent', 'invitation']);
    expect(getOnboardingSteps(true, false)).not.toContain('healthConsent');
    expect(getOnboardingChapters(steps, steps.indexOf('healthConsent')).active).toBe('about');
  });

  it('keeps the invitation optional and in front of the baby questions', () => {
    expect(getOnboardingSteps(true, false, true)).toEqual([
      'welcome', 'profile', 'invitation', 'babyStatus', 'dates', 'needs', 'productMoment', 'trial',
    ]);
  });

  it('uses the linked baby instead of asking an invited parent to enter baby details again', () => {
    expect(getOnboardingSteps(true, true)).toEqual(['welcome', 'profile', 'invitation']);
    expect(getOnboardingSteps(false, true)).toEqual(['welcome', 'profile', 'invitation']);
  });

  it('moves one step at a time in both directions', () => {
    const steps = getOnboardingSteps(false, false, true);
    const demo = steps.indexOf('productMoment');
    expect(steps[getNextOnboardingIndex(steps, demo)]).toBe('trial');
    expect(steps[getPreviousOnboardingIndex(steps, demo)]).toBe('needs');
    expect(getPreviousOnboardingIndex(steps, 0)).toBe(0);
  });

  it('groups progress into three chapters that fill one after another', () => {
    const steps = getOnboardingSteps(false, false, true, true);
    expect(getOnboardingChapters(steps, 0)).toMatchObject({ active: null, activeIndex: -1 });
    expect(getOnboardingChapters(steps, 0).chapters.map(chapter => chapter.key)).toEqual(['about', 'baby', 'start']);
    const atDates = getOnboardingChapters(steps, steps.indexOf('dates'));
    expect(atDates.active).toBe('baby');
    expect(atDates.chapters.map(chapter => chapter.fill)).toEqual([1, 1, 0]);
    expect(getOnboardingChapters(steps, steps.indexOf('productMoment')).chapters[2].fill).toBeCloseTo(2 / 3);
    expect(getOnboardingChapters(steps, steps.indexOf('trial')).chapters.map(chapter => chapter.fill)).toEqual([1, 1, 1]);
  });

  it('shows a single chapter for an invited parent', () => {
    const steps = getOnboardingSteps(false, true);
    const progress = getOnboardingChapters(steps, steps.indexOf('profile'));
    expect(progress.chapters).toEqual([{ key: 'about', fill: 1 / 2 }]);
  });

  it('opens the start tab chosen in the needs step', () => {
    const cases = [
      [true, 'sleep', '/(tabs)/sleep-tracker'],
      [true, 'daily', '/(tabs)/daily_old'],
      [true, null, '/(tabs)/daily_old'],
      [false, 'overview', '/(tabs)/pregnancy-home'],
      [false, 'checklist', '/(tabs)/explore'],
      [false, null, '/(tabs)/pregnancy-home'],
      // A need from the other stage falls back instead of opening an unrelated tab.
      [true, 'checklist', '/(tabs)/daily_old'],
      [false, 'sleep', '/(tabs)/pregnancy-home'],
    ] as const;
    for (const [born, need, route] of cases) {
      expect(getOnboardingDestination(born, getPersonalizedStart(born, need))).toBe(route);
    }
  });

  it('continues to the corresponding home after access is resolved', () => {
    expect(getOnboardingDestination(true)).toBe('/(tabs)/home');
    expect(getOnboardingDestination(false)).toBe('/(tabs)/pregnancy-home');
    expect(getOnboardingDestination(true, 'sleep')).toBe('/(tabs)/sleep-tracker');
    expect(getOnboardingDestination(true, 'daily')).toBe('/(tabs)/daily_old');
    expect(getOnboardingDestination(false, 'checklist')).toBe('/(tabs)/explore');
    expect(getOnboardingDestination(false, 'memories')).toBe('/(tabs)/pregnancy-home');
    expect(getOnboardingDestination(false, 'sleep')).toBe('/(tabs)/pregnancy-home');
  });
});

describe('onboarding pregnancy progress', () => {
  const now = new Date(2026, 8, 9, 12);

  it('uses completed weeks plus days and a one-based week label', () => {
    const due = new Date(2026, 8, 9 + 120, 0);
    expect(getOnboardingPregnancyProgress(due, now)).toMatchObject({
      week: 23, completedWeeks: 22, day: 6, daysUntilDue: 120,
    });
  });

  it('handles the due date and an overdue pregnancy without negative remaining days in the progress bar', () => {
    expect(getOnboardingPregnancyProgress(now, now)).toMatchObject({ daysUntilDue: 0, progress: 1 });
    expect(getOnboardingPregnancyProgress(new Date(2026, 8, 7), now))
      .toMatchObject({ daysUntilDue: -2, completedWeeks: 40, day: 2, progress: 1 });
  });

  it('uses calendar dates even when times differ around a daylight-saving transition', () => {
    expect(getOnboardingPregnancyProgress(new Date(2026, 2, 30, 0), new Date(2026, 2, 28, 23)))
      .toMatchObject({ daysUntilDue: 2 });
  });

  it('does not invent a pregnancy week for missing or implausible dates', () => {
    expect(getOnboardingPregnancyProgress(null, now)).toBeNull();
    expect(getOnboardingPregnancyProgress(new Date('invalid'), now)).toBeNull();
    expect(getOnboardingPregnancyProgress(new Date(2028, 0, 1), now)).toBeNull();
    expect(getOnboardingPregnancyProgress(new Date(2025, 0, 1), now)).toBeNull();
  });
});
