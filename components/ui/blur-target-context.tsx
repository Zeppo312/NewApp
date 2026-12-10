import React, { createContext, type RefObject } from 'react';
import type { View } from 'react-native';

/** The Android blur source of the current window: the wallpaper only, never cards. */
export const HomeBlurTarget = createContext<RefObject<View | null> | undefined>(undefined);

/**
 * Native Modals open their own window. Cards inside must not sample the
 * page's blur target below that window; without one they keep the readable frost.
 */
export function GlassModalBoundary({ children }: { children: React.ReactNode }) {
  return <HomeBlurTarget value={undefined}>{children}</HomeBlurTarget>;
}
