import { AppState, type NativeEventSubscription } from 'react-native';

export const SLEEP_PREDICTION_INTERVAL_MS = 5 * 60 * 1000;

// One shared 5-minute clock for every sleep-prediction consumer (notification
// engine in _layout, Sleep Tracker). Runs only in the foreground; on return it
// fires at once if a tick is overdue, otherwise it waits out the remainder.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let appStateSubscription: NativeEventSubscription | undefined;
let lastTickAt = 0;

const foreground = () => AppState.currentState === 'active' || AppState.currentState === null;

function stop() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

function tick() {
  timer = undefined;
  lastTickAt = Date.now();
  listeners.forEach((listener) => listener());
  schedule();
}

function schedule() {
  stop();
  if (listeners.size === 0 || !foreground()) return;
  const remaining = SLEEP_PREDICTION_INTERVAL_MS - (Date.now() - lastTickAt);
  if (remaining <= 0) tick();
  else timer = setTimeout(tick, remaining);
}

/** Subscribe to the shared tick. The caller does its own initial load. */
export function subscribeSleepPredictionTick(listener: () => void) {
  if (listeners.size === 0) lastTickAt = Date.now();
  listeners.add(listener);
  appStateSubscription ??= AppState.addEventListener('change', schedule);
  if (timer === undefined) schedule();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stop();
    appStateSubscription?.remove();
    appStateSubscription = undefined;
  };
}
