import React from 'react';
import { Dimensions, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { NeedsStep, ProductTryout } from '../../components/onboarding/personalized-steps';
import { TrialStep, WelcomeStep } from '../../components/onboarding/value-steps';
import { TrackerPreview } from '../../components/onboarding/tracker-preview';
import { SleepTimerFace } from '../../components/tracking/SleepTimerFace';
import ActivityCard from '../../components/ActivityCard';
import { getOnboardingNeeds, getPersonalizedStart } from '../onboarding-personalization';

jest.mock('@/hooks/useColorScheme', () => ({ useColorScheme: () => 'light' }));
jest.mock('@/hooks/useAdaptiveColors', () => ({ useAdaptiveColors: () => ({ effectiveScheme: 'light', hasCustomBackground: false, isDarkBackground: false }) }));
jest.mock('@/contexts/LocaleContext', () => ({ useLocale: () => ({ locale: 'de' }) }));
jest.mock('@/components/ui/IconSymbol', () => ({ IconSymbol: () => null }));
jest.mock('@/components/ThemedBackground', () => ({ ThemedBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => false,
  cubicBezier: () => 'ease-out',
}));

describe('personalized onboarding', () => {
  let tree: ReactTestRenderer;
  beforeEach(() => Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 }, screen: { width: 390, height: 844, scale: 3, fontScale: 1 } }));
  afterEach(() => { act(() => tree?.unmount()); jest.useRealTimers(); });
  const text = () => tree.root.findAllByType(Text).map(node => node.props.children).flat().join(' ');
  const press = (label: string) => {
    const button = tree.root.findAll(node => typeof node.props.onPress === 'function').find(node =>
      node.props.accessibilityLabel === label || node.findAllByType(Text).some(child => child.props.children === label),
    );
    expect(button).toBeDefined();
    act(() => button!.props.onPress());
  };

  it('welcomes with real tracker cards in read-only mode as example entries', () => {
    act(() => { tree = create(<WelcomeStep locale="de" />); });
    expect(text()).toContain('Weniger im Kopf.');
    const cards = tree.root.findAllByType(ActivityCard);
    expect(cards).toHaveLength(2);
    expect(cards.every(card => card.props.readOnly)).toBe(true);
    expect(cards.map(card => card.props.entry.entry_type)).toEqual(['feeding', 'sleep']);
  });
  it('promises payment only after the free week and keeps cancellation visible', () => {
    act(() => { tree = create(<TrialStep locale="de" />); });
    expect(text()).toContain('Erst ausprobieren.');
    expect(text()).toContain('Heute keine Zahlung');
    expect(text()).toContain('Nach 7 Tagen');
    expect(text()).toContain('Kündigst du vorher, zahlst du nichts.');
  });
  it('prioritizes readable activity cards over fixed-size decoration with larger text', () => {
    Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 2 } });
    act(() => { tree = create(<TrackerPreview locale="de" kind="sleep" />); });
    expect(tree.root.findAllByType(SleepTimerFace)).toHaveLength(0);
    expect(tree.root.findAllByType(ActivityCard)).toHaveLength(1);
    expect(text()).toContain('09:05');
  });
  it('offers stage-appropriate priorities and rejects stale choices after changing stage', () => {
    expect(getOnboardingNeeds(false)).toEqual(['overview', 'checklist']);
    expect(getPersonalizedStart(false, 'sleep')).toBe('overview');
    expect(getPersonalizedStart(true, 'checklist')).toBe('daily');
    expect(getPersonalizedStart(true, 'memories')).toBe('daily');
  });
  it('reports an explicit priority selection to the parent flow', () => {
    const onSelect = jest.fn();
    act(() => { tree = create(<NeedsStep locale="de" isBabyBorn value={null} onSelect={onSelect} />); });
    press('Schlaf einfach festhalten');
    expect(onSelect).toHaveBeenCalledWith('sleep');
    expect(text()).not.toContain('Deine Schwangerschaft');
    act(() => tree.update(<NeedsStep locale="de" isBabyBorn={false} value="checklist" onSelect={onSelect} />));
    expect(text()).not.toContain('Schlaf einfach festhalten');
    expect(tree.root.findAll(node => node.props.selected === true && typeof node.props.onPress === 'function')).toHaveLength(1);
  });
  it('runs and stops a real local example timer, and cleans up the interval', () => {
    jest.useFakeTimers();
    act(() => { tree = create(<ProductTryout locale="de" need="sleep" dueDate={null} />); });
    expect(text()).not.toContain('Du siehst die Schlafzeit hier.');
    press('Schlaf starten');
    act(() => jest.advanceTimersByTime(65000));
    expect(text()).toContain('00:01:05');
    press('Aufwachen festhalten');
    expect(text()).toContain('Schlafzeit festgehalten');
    expect(text()).toContain('Du siehst die Schlafzeit hier.');
    expect(jest.getTimerCount()).toBe(0);
    press('Noch einmal ausprobieren');
    expect(text()).toContain('Bereit für eine Schlafpause');
    expect(text()).not.toContain('Du siehst die Schlafzeit hier.');
  });
  it('lets an expecting parent check off a task without newborn tracking', () => {
    act(() => { tree = create(<ProductTryout locale="de" need="checklist" dueDate={null} />); });
    press('Kliniktasche vorbereiten');
    expect(text()).toContain('1 von 1 erledigt');
    expect(text()).toContain('wird nicht gespeichert');
    expect(text()).not.toContain('Mahlzeit');
  });
  it('lets parents create and reset a local meal preview', () => {
    act(() => { tree = create(<ProductTryout locale="de" need="daily" dueDate={null} />); });
    press('Mahlzeit eintragen');
    expect(text()).toContain('120ml');
    expect(text()).toContain('08:10');
    press('Noch einmal ausprobieren');
    expect(text()).toContain('Mahlzeit eintragen');
  });
  it('reports completed and reset demo states without forcing feedback inside the preview', () => {
    const onCompletionChange = jest.fn();
    act(() => { tree = create(<ProductTryout locale="de" need="daily" dueDate={null} onCompletionChange={onCompletionChange} />); });
    expect(onCompletionChange).toHaveBeenLastCalledWith(false);
    press('Mahlzeit eintragen');
    expect(onCompletionChange).toHaveBeenLastCalledWith(true);
    press('Noch einmal ausprobieren');
    expect(onCompletionChange).toHaveBeenLastCalledWith(false);
  });
  it('requires text for a memory and keeps it only in the resettable preview', () => {
    act(() => { tree = create(<ProductTryout locale="de" need="memories" dueDate={null} />); });
    expect(tree.root.findAll(node => node.props.disabled === true).length).toBeGreaterThan(0);
    act(() => tree.root.findByType(TextInput).props.onChangeText('Ein schöner Augenblick'));
    press('Als Vorschau festhalten');
    expect(text()).toContain('Ein schöner Augenblick');
    press('Noch einmal ausprobieren');
    expect(tree.root.findByType(TextInput).props.value).toBe('');
  });
  it('shows the actual pregnancy week and reveals its localized comparison', () => {
    act(() => { tree = create(<ProductTryout locale="en" need="overview" dueDate={new Date(2027, 0, 7)} now={new Date(2026, 8, 9)} />); });
    expect(text()).toContain('Week 23');
    press('See the size comparison');
    expect(text()).toContain('About the size of');
  });
});
