import React from 'react';
import { Text } from 'react-native';
import { Circle, Path } from 'react-native-svg';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PregnancyProgressRing } from '@/components/PregnancyProgressRing';
import { LottiWeekRing } from '@/components/LottiWeekRing';

let mockReducedMotion = false;
let mockActive = true;
let mockWeek = { days: [true, true, true, true, true, true, true], activeDays: 7, todayIndex: 4 };
const mockTiming = jest.fn((value: number) => value);
const mockRepeat = jest.fn((value: number) => value);
const mockCancel = jest.fn();
jest.mock('@/hooks/useScreenActive', () => ({ useScreenActive: () => mockActive }));
jest.mock('@/hooks/useLottiWeek', () => ({ useLottiWeek: () => mockWeek }));
jest.mock('@/hooks/useAdaptiveColors', () => ({ useAdaptiveColors: () => ({ effectiveScheme: 'light' }) }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: {
    View: jest.requireActual('react-native').View,
    createAnimatedComponent: (component: unknown) => component,
  },
  useReducedMotion: () => mockReducedMotion,
  useSharedValue: (initial: number) => {
    const { useState } = jest.requireActual('react');
    return useState(() => {
      let value = initial;
      return { get: () => value, set: (next: number) => { value = next; } };
    })[0];
  },
  useAnimatedProps: (read: () => unknown) => ({ read }),
  useAnimatedStyle: () => ({}),
  cancelAnimation: (...args: unknown[]) => mockCancel(...args),
  Easing: { bezier: () => (value: number) => value },
  withTiming: (value: number) => mockTiming(value),
  withDelay: (_delay: number, value: number) => value,
  withRepeat: (value: number) => mockRepeat(value),
}));

let tree: ReactTestRenderer;
beforeEach(() => {
  jest.clearAllMocks();
  mockReducedMotion = false;
  mockActive = true;
  mockWeek = { days: [true, true, true, true, true, true, true], activeDays: 7, todayIndex: 4 };
});
afterEach(() => { act(() => tree?.unmount()); });

it.each([[25, 0.75], [-10, 1], [120, 0], [Number.NaN, 1]])(
  'keeps pregnancy progress geometry correct for %s percent', (percent, remaining) => {
    act(() => { tree = create(<PregnancyProgressRing percent={percent} contentSize={68}><Text>Baby</Text></PregnancyProgressRing>); });
    const arc = tree.root.findAllByType(Circle).find(node => node.props.animatedProps);
    const circumference = 2 * Math.PI * arc!.props.r;
    expect(arc!.props.animatedProps.read().strokeDashoffset).toBeCloseTo(circumference * remaining);
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'Baby')).toBe(true);
  },
);

it('shows completed segments with the requested stroke width and skips motion when reduced motion is enabled', () => {
  mockReducedMotion = true;
  act(() => { tree = create(<LottiWeekRing contentSize={68} ringStroke={7.5}><Text>Baby</Text></LottiWeekRing>); });
  const filled = tree.root.findAllByType(Path).filter(node => node.props.animatedProps);
  expect(filled).toHaveLength(7);
  expect(filled.every(node => node.props.strokeWidth === 7.5 && node.props.animatedProps.read().opacity === 1)).toBe(true);
  expect(mockTiming).not.toHaveBeenCalled();
  expect(mockRepeat).not.toHaveBeenCalled();
});

it('cancels the completion pulse while hidden, then restarts it when visible', () => {
  const ring = () => <LottiWeekRing contentSize={68}><Text>Baby</Text></LottiWeekRing>;
  act(() => { tree = create(ring()); });
  expect(mockRepeat).toHaveBeenCalledTimes(1);
  mockActive = false;
  act(() => tree.update(ring()));
  expect(mockCancel).toHaveBeenCalled();
  expect(mockRepeat).toHaveBeenCalledTimes(1);
  mockActive = true;
  act(() => tree.update(ring()));
  expect(mockRepeat).toHaveBeenCalledTimes(2);
});

it('does not pulse an incomplete week', () => {
  mockWeek = { days: [true, false, false, false, false, false, false], activeDays: 1, todayIndex: 4 };
  act(() => { tree = create(<LottiWeekRing contentSize={68}><Text>Baby</Text></LottiWeekRing>); });
  const filled = tree.root.findAllByType(Path).filter(node => node.props.animatedProps);
  expect(filled.map(node => node.props.animatedProps.read().opacity)).toEqual([1, 0, 0, 0, 0, 0, 0]);
  expect(mockRepeat).not.toHaveBeenCalled();
});
