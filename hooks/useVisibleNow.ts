import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@/lib/navigation/useFocusEffect';

/** A display clock: no ticks on hidden screens or while the app is inactive. */
export function useVisibleNow(intervalMs: number | null) {
  const [now, setNow] = useState(() => Date.now());

  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const sync = () => {
      stop();
      if (intervalMs === null) return;
      if (AppState.currentState !== 'active' && AppState.currentState !== null) return;
      const tick = () => {
        const time = Date.now();
        setNow(time);
        // Align minute-only clocks (and day changes) with the wall clock.
        timer = setTimeout(tick, intervalMs - time % intervalMs);
      };
      tick();
    };
    sync();
    const subscription = AppState.addEventListener('change', sync);
    return () => {
      stop();
      subscription.remove();
    };
  }, [intervalMs]));

  return now;
}
