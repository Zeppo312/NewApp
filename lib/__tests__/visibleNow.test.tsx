import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useVisibleNow } from '@/hooks/useVisibleNow';
import { useScreenActive } from '@/hooks/useScreenActive';

const mockFocus = React.createContext(true);
jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    const { useContext, useEffect } = jest.requireActual('react');
    const focused = useContext(mockFocus);
    useEffect(() => focused ? callback() : undefined, [callback, focused]);
  },
}));
jest.mock('expo-router/react-navigation', () => ({
  useIsFocused: () => jest.requireActual('react').useContext(mockFocus),
}));

const originalAppState = AppState.currentState;
const listeners = new Set<(state: AppStateStatus) => void>();
let tree: ReactTestRenderer;
let clock: number;
const renderClock = jest.fn();
const renderPage = jest.fn();

function Clock({ interval = 1000 }: { interval?: number | null }) {
  const now = useVisibleNow(interval);
  React.useLayoutEffect(() => { clock = now; });
  renderClock();
  return <Text>{now}</Text>;
}

function Page({ interval = 1000 }: { interval?: number | null }) {
  renderPage();
  return <Clock interval={interval} />;
}

function Screen({ focused = true, interval = 1000 }: { focused?: boolean; interval?: number | null }) {
  return <mockFocus.Provider value={focused}><Page interval={interval} /></mockFocus.Provider>;
}

function appState(state: AppStateStatus) {
  act(() => {
    Object.defineProperty(AppState, 'currentState', { configurable: true, value: state });
    listeners.forEach(listener => listener(state));
  });
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-10-23T12:00:00Z') });
  renderClock.mockClear();
  renderPage.mockClear();
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
    listeners.add(callback);
    return { remove: () => { listeners.delete(callback); } };
  });
});

afterEach(() => {
  act(() => tree?.unmount());
  expect(listeners.size).toBe(0);
  expect(jest.getTimerCount()).toBe(0);
  jest.restoreAllMocks();
  jest.useRealTimers();
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: originalAppState });
});

it('ticks only the child display, leaving the containing page untouched', () => {
  act(() => { tree = create(<Screen />); });
  const initial = clock;
  const pageRenders = renderPage.mock.calls.length;
  renderClock.mockClear();
  for (let second = 0; second < 10; second += 1) act(() => jest.advanceTimersByTime(1000));
  expect(clock - initial).toBe(10_000);
  expect(renderClock).toHaveBeenCalledTimes(10);
  expect(renderPage).toHaveBeenCalledTimes(pageRenders);
});

it('does not tick a hidden tab and catches up from wall time when it regains focus', () => {
  act(() => { tree = create(<Screen />); });
  act(() => { tree.update(<Screen focused={false} />); });
  renderClock.mockClear();
  act(() => jest.advanceTimersByTime(90_000));
  expect(renderClock).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
  act(() => { tree.update(<Screen />); });
  expect(clock).toBe(Date.now());
  expect(jest.getTimerCount()).toBe(1);
});

it('pauses for inactive/background states and resumes without losing elapsed time or duplicating timers', () => {
  act(() => { tree = create(<Screen />); });
  appState('inactive');
  appState('background');
  renderClock.mockClear();
  act(() => jest.advanceTimersByTime(300_000));
  expect(renderClock).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
  appState('active');
  appState('active');
  expect(clock).toBe(Date.now());
  expect(jest.getTimerCount()).toBe(1);
});

it('does not start a clock while mounted in the background', () => {
  appState('background');
  act(() => { tree = create(<Screen />); });
  renderClock.mockClear();
  act(() => jest.advanceTimersByTime(10_000));
  expect(renderClock).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
  appState('active');
  expect(clock).toBe(Date.now());
});

it('uses minute cadence for minute-only values and replaces the timer when cadence changes', () => {
  act(() => { tree = create(<Screen interval={60_000} />); });
  renderClock.mockClear();
  act(() => jest.advanceTimersByTime(59_000));
  expect(renderClock).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1000));
  expect(clock).toBe(Date.now());
  act(() => { tree.update(<Screen interval={1000} />); });
  expect(jest.getTimerCount()).toBe(1);
  act(() => jest.advanceTimersByTime(1000));
  expect(clock).toBe(Date.now());
  act(() => { tree.update(<Screen interval={null} />); });
  expect(jest.getTimerCount()).toBe(0);
});

it('does not start hidden-tab work when the app returns to the foreground', () => {
  act(() => { tree = create(<Screen />); });
  appState('background');
  act(() => { tree.update(<Screen focused={false} />); });
  appState('active');
  expect(jest.getTimerCount()).toBe(0);
});

it('updates at the next minute boundary even when mounted just before midnight', () => {
  jest.setSystemTime(new Date('2026-10-23T23:59:59.250Z'));
  act(() => { tree = create(<Screen interval={60_000} />); });
  renderClock.mockClear();
  act(() => jest.advanceTimersByTime(749));
  expect(renderClock).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1));
  expect(clock).toBe(new Date('2026-10-24T00:00:00Z').getTime());
  expect(renderClock).toHaveBeenCalledTimes(1);
});

it('marks decorative motion active only when the screen is focused and the app is in the foreground', () => {
  let active = false;
  function MotionProbe() {
    const visible = useScreenActive();
    React.useLayoutEffect(() => { active = visible; });
    return null;
  }
  const render = (focused: boolean) => <mockFocus.Provider value={focused}><MotionProbe /></mockFocus.Provider>;
  act(() => { tree = create(render(true)); });
  expect(active).toBe(true);
  appState('inactive');
  expect(active).toBe(false);
  appState('background');
  expect(active).toBe(false);
  appState('active');
  expect(active).toBe(true);
  act(() => { tree.update(render(false)); });
  expect(active).toBe(false);
  appState('background');
  appState('active');
  expect(active).toBe(false);
});
