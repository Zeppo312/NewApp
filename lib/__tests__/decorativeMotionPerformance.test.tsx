import React from 'react';
import { Animated, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import PremiumHighlights, { type PremiumHighlightItem } from '@/components/PremiumHighlights';

let mockActive = true;
let mockReducedMotion = false;
jest.mock('@/hooks/useScreenActive', () => ({ useScreenActive: () => mockActive }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/contexts/LocaleContext', () => ({ useLocale: () => ({ locale: 'de' }) }));
jest.mock('@/lib/fontScaling', () => ({ useFontScale: () => 1 }));
jest.mock('@/components/ui/home-glass', () => ({ HomeGlassSurface: jest.requireActual('react-native').View, androidHomeShadow: {} }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: jest.requireActual('react-native').View }));

const items: PremiumHighlightItem[] = Array.from({ length: 3 }, (_, index) => ({
  key: `feature-${index}`, emoji: '💜', title: `Feature ${index}`, subtitle: 'Öffnen', onPress: jest.fn(),
}));
let tree: ReactTestRenderer;
let animations: { start: jest.Mock; stop: jest.Mock; reset: jest.Mock }[];
const panel = (entries = items) => <PremiumHighlights items={entries} onUnlock={jest.fn()} />;

beforeEach(() => {
  mockActive = true;
  mockReducedMotion = false;
  animations = [];
  jest.spyOn(Animated, 'loop').mockImplementation(() => {
    const animation = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
    animations.push(animation);
    return animation;
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  jest.restoreAllMocks();
});

it('stops all nine panel animations when hidden and restarts them on return', () => {
  act(() => { tree = create(panel()); });
  expect(animations).toHaveLength(9);
  expect(animations.every(animation => animation.start.mock.calls.length === 1)).toBe(true);
  mockActive = false;
  act(() => tree.update(panel()));
  expect(animations.every(animation => animation.stop.mock.calls.length === 1)).toBe(true);
  expect(tree.root.findAllByType(Text).some(node => React.Children.toArray(node.props.children).includes('Feature 0'))).toBe(true);
  mockActive = true;
  act(() => tree.update(panel()));
  expect(animations).toHaveLength(18);
});

it.each(['hidden', 'reduced motion', 'empty'] as const)('does not start decorative loops for %s', mode => {
  mockActive = mode !== 'hidden';
  mockReducedMotion = mode === 'reduced motion';
  act(() => { tree = create(panel(mode === 'empty' ? [] : items)); });
  expect(animations).toHaveLength(0);
});

it('cancels existing motion when reduced motion is enabled without removing the controls', () => {
  act(() => { tree = create(panel()); });
  mockReducedMotion = true;
  act(() => tree.update(panel()));
  expect(animations.every(animation => animation.stop.mock.calls.length === 1)).toBe(true);
  expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Feature 0').length).toBeGreaterThan(0);
});
