import { AppState, type AppStateStatus } from 'react-native';
import { SLEEP_PREDICTION_INTERVAL_MS, subscribeSleepPredictionTick } from '@/lib/sleepPredictionTicker';

const originalAppState = AppState.currentState;
const listeners = new Set<(state: AppStateStatus) => void>();

function appState(state: AppStateStatus) {
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: state });
  listeners.forEach(listener => listener(state));
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-10-26T12:00:00Z') });
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
    listeners.add(callback);
    return { remove: () => { listeners.delete(callback); } };
  });
});

afterEach(() => {
  expect(listeners.size).toBe(0);
  expect(jest.getTimerCount()).toBe(0);
  jest.restoreAllMocks();
  jest.useRealTimers();
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: originalAppState });
});

it('drives every consumer from one timer instead of one interval each', () => {
  const layout = jest.fn();
  const tracker = jest.fn();
  const offLayout = subscribeSleepPredictionTick(layout);
  jest.advanceTimersByTime(60_000);
  const offTracker = subscribeSleepPredictionTick(tracker);
  expect(jest.getTimerCount()).toBe(1);
  expect(listeners.size).toBe(1);

  jest.advanceTimersByTime(SLEEP_PREDICTION_INTERVAL_MS - 60_000);
  expect(layout).toHaveBeenCalledTimes(1);
  expect(tracker).toHaveBeenCalledTimes(1);

  offTracker();
  jest.advanceTimersByTime(SLEEP_PREDICTION_INTERVAL_MS);
  expect(layout).toHaveBeenCalledTimes(2);
  expect(tracker).toHaveBeenCalledTimes(1);
  offLayout();
});

it('does not fire on subscribe; the caller does its own initial load', () => {
  const listener = jest.fn();
  const off = subscribeSleepPredictionTick(listener);
  expect(listener).not.toHaveBeenCalled();
  off();
});

it('pauses in the background and fires at once on return if a tick is overdue', () => {
  const listener = jest.fn();
  const off = subscribeSleepPredictionTick(listener);
  appState('background');
  expect(jest.getTimerCount()).toBe(0);
  jest.advanceTimersByTime(2 * SLEEP_PREDICTION_INTERVAL_MS);
  expect(listener).not.toHaveBeenCalled();

  appState('active');
  expect(listener).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(SLEEP_PREDICTION_INTERVAL_MS);
  expect(listener).toHaveBeenCalledTimes(2);
  off();
});

it('waits out the remaining interval after a short trip to the background', () => {
  const listener = jest.fn();
  const off = subscribeSleepPredictionTick(listener);
  jest.advanceTimersByTime(60_000);
  appState('inactive');
  jest.advanceTimersByTime(60_000);
  appState('active');
  expect(listener).not.toHaveBeenCalled();
  jest.advanceTimersByTime(SLEEP_PREDICTION_INTERVAL_MS - 120_000 - 1);
  expect(listener).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(listener).toHaveBeenCalledTimes(1);
  off();
});

it('does not start a timer while subscribing in the background', () => {
  appState('background');
  const listener = jest.fn();
  const off = subscribeSleepPredictionTick(listener);
  expect(jest.getTimerCount()).toBe(0);
  off();
});
