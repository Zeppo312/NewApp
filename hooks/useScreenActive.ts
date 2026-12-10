import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router/react-navigation';

const subscribe = (listener: () => void) => {
  const subscription = AppState.addEventListener('change', listener);
  return () => subscription.remove();
};
const foreground = () => AppState.currentState === 'active' || AppState.currentState === null;

/** Decorative motion and carousels only need to run on the visible screen. */
export function useScreenActive() {
  const focused = useIsFocused();
  const active = useSyncExternalStore(subscribe, foreground, () => true);
  return focused && active;
}
