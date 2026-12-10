import { differenceInCalendarDays } from 'date-fns';

/** Bumped whenever the step list changes, so funnel data from different flows stays separable. */
export const ONBOARDING_FLOW_VERSION = 'v2';

export type OnboardingStep =
  | 'welcome' | 'profile' | 'healthConsent' | 'invitation' | 'babyStatus' | 'dates'
  | 'needs' | 'productMoment' | 'trial';

/**
 * The trial explanation is only shown where the store actually grants the free week (iOS intro offer).
 * The health consent comes right before the first step that touches health data: redeeming an
 * invitation syncs the due date, and the baby questions ask about pregnancy and birth.
 */
export function getOnboardingSteps(showInvitation: boolean, isLinked: boolean, showTrial = false, askHealthConsent = false): OnboardingStep[] {
  const consent = askHealthConsent ? ['healthConsent' as const] : [];
  if (isLinked) return ['welcome', 'profile', ...consent, 'invitation'];
  return [
    'welcome', 'profile', ...consent,
    ...(showInvitation ? ['invitation' as const] : []),
    'babyStatus', 'dates', 'needs', 'productMoment',
    ...(showTrial ? ['trial' as const] : []),
  ];
}

export type OnboardingChapter = 'about' | 'baby' | 'start';

const chapterOfStep: Record<OnboardingStep, OnboardingChapter | null> = {
  welcome: null,
  profile: 'about', healthConsent: 'about', invitation: 'about',
  babyStatus: 'baby', dates: 'baby',
  needs: 'start', productMoment: 'start', trial: 'start',
};

/** Groups the flow into a few chapters, each with its own fill, so progress stays readable. */
export function getOnboardingChapters(steps: OnboardingStep[], current: number) {
  const chapters: { key: OnboardingChapter; fill: number }[] = [];
  for (const key of steps.map(step => chapterOfStep[step])) {
    if (key && !chapters.some(chapter => chapter.key === key)) chapters.push({ key, fill: 0 });
  }
  const active = chapterOfStep[steps[current]];
  for (const chapter of chapters) {
    const indices = steps.flatMap((step, index) => chapterOfStep[step] === chapter.key ? [index] : []);
    const done = indices.filter(index => index <= current).length;
    chapter.fill = done / indices.length;
  }
  const activeIndex = active ? chapters.findIndex(chapter => chapter.key === active) : -1;
  return { chapters, active, activeIndex };
}

export function getNextOnboardingIndex(_steps: OnboardingStep[], current: number) {
  return current + 1;
}

export function getPreviousOnboardingIndex(_steps: OnboardingStep[], current: number) {
  return Math.max(0, current - 1);
}

export type OnboardingStart = 'daily' | 'sleep' | 'overview' | 'checklist' | 'memories';

export function getOnboardingDestination(isBabyBorn: boolean, start?: OnboardingStart) {
  // Legacy preferences use the same fallback as getPersonalizedStart.
  if (start === 'memories') start = isBabyBorn ? 'daily' : 'overview';
  if (isBabyBorn && start === 'daily') return '/(tabs)/daily_old' as const;
  if (isBabyBorn && start === 'sleep') return '/(tabs)/sleep-tracker' as const;
  if (!isBabyBorn && start === 'checklist') return '/(tabs)/explore' as const;
  return isBabyBorn ? '/(tabs)/home' as const : '/(tabs)/pregnancy-home' as const;
}

/** Calendar days avoid a one-day jump at daylight-saving transitions. */
export function getOnboardingPregnancyProgress(dueDate: Date | null, now = new Date()) {
  if (!dueDate || !Number.isFinite(dueDate.getTime()) || !Number.isFinite(now.getTime())) return null;
  const daysUntilDue = differenceInCalendarDays(dueDate, now);
  const daysPregnant = 280 - daysUntilDue;
  // Do not invent a week when an implausible or very old date was supplied.
  if (daysPregnant < 0 || daysPregnant >= 294) return null;
  return {
    week: Math.floor(daysPregnant / 7) + 1,
    completedWeeks: Math.floor(daysPregnant / 7),
    day: daysPregnant % 7,
    daysUntilDue,
    progress: Math.min(1, daysPregnant / 280),
  };
}
