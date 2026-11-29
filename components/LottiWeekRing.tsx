/**
 * LottiWeekRing — Wochen-Progress als Ring um beliebige Children
 * (z. B. das BabySwitcherButton im Greeting).
 *
 * 7 Bogensegmente — eines pro Wochentag (Mo..So). Jeder Tag mit mindestens
 * einem Eintrag in einem Kernbereich (Essen, Pflege, Schlaf) füllt sein
 * Segment lila. Bei voller Woche (oder Sonntag mit ≥3 Tagen) gibt es einen
 * sanften Halo, sonst alles still.
 *
 * Bewusst keine Streak/XP/Level-Mechanik.
 */

import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useAdaptiveColors } from '@/hooks/useAdaptiveColors';
import { useLottiWeek } from '@/hooks/useLottiWeek';
import { useScreenActive } from '@/hooks/useScreenActive';

const ACCENT_PURPLE = '#5E3DB3';

const DAY_COUNT = 7;
const GAP_DEG = 7;
const SEG_DEG = (360 - GAP_DEG * DAY_COUNT) / DAY_COUNT;

const polar = (cx: number, cy: number, r: number, deg: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
};

const arcPath = (
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
) => {
  const [sx, sy] = polar(cx, cy, r, startDeg);
  const [ex, ey] = polar(cx, cy, r, endDeg);
  const sweep = endDeg - startDeg;
  const largeArcFlag = sweep > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
};

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function WeekSegment({ d, on, index, strokeWidth, reducedMotion }: { d: string; on: boolean; index: number; strokeWidth: number; reducedMotion: boolean }) {
  const opacity = useSharedValue(0);
  useEffect(() => {
    const target = on ? 1 : 0;
    opacity.set(reducedMotion ? target : withDelay(on ? 60 * index : 0, withTiming(target, {
      duration: 320,
      easing: Easing.bezier(0.23, 1, 0.32, 1),
    })));
    return () => cancelAnimation(opacity);
  }, [on, index, opacity, reducedMotion]);
  const animatedProps = useAnimatedProps(() => ({ opacity: opacity.get() }));
  return <AnimatedPath d={d} stroke={ACCENT_PURPLE} strokeWidth={strokeWidth} strokeLinecap="round" fill="none" animatedProps={animatedProps} />;
}

type Props = {
  /** Inhalt — typischerweise das Babyfoto / der BabySwitcherButton */
  children: React.ReactNode;
  /** Größe des Inhalts (Avatar). Der Ring wird drumherum gezeichnet. */
  contentSize: number;
  /** Abstand zwischen Inhalt und Ring (default 4) */
  inset?: number;
  /** Strichstärke des Rings (default 4.5) */
  ringStroke?: number;
  /** Style auf den äußeren Wrapper */
  style?: ViewStyle;
  /** Sanftes Atmen bei voller Woche aktivieren (default true) */
  pulseWhenComplete?: boolean;
};

export function LottiWeekRing({
  children,
  contentSize,
  inset = 4,
  ringStroke = 4.5,
  style,
  pulseWhenComplete = true,
}: Props) {
  const adaptiveColors = useAdaptiveColors();
  const { days, activeDays, todayIndex } = useLottiWeek();
  const reducedMotion = useReducedMotion();
  const screenActive = useScreenActive();

  const isDark =
    adaptiveColors.effectiveScheme === 'dark' || adaptiveColors.isDarkBackground;
  const arcEmptyColor = isDark
    ? 'rgba(255,255,255,0.18)'
    : 'rgba(94,61,179,0.16)';
  const haloColor = isDark
    ? 'rgba(142,104,220,0.30)'
    : 'rgba(94,61,179,0.22)';

  // Geometrie: Ring sitzt direkt außerhalb des Inhalts.
  // Outer canvas = contentSize + 2 * (inset + ringStroke + halo-padding)
  const haloPad = 6; // Platz für sanften Glow bei Voll
  const ringRadius = contentSize / 2 + inset + ringStroke / 2;
  const canvasSize = ringRadius * 2 + ringStroke + haloPad * 2;
  const center = canvasSize / 2;

  const isSundayToday = todayIndex === 6;
  const isWeekComplete =
    activeDays >= DAY_COUNT || (isSundayToday && activeDays >= 3);

  const segmentPaths = useMemo(() => {
    return Array.from({ length: DAY_COUNT }, (_, i) => {
      const segCenter = i * (SEG_DEG + GAP_DEG);
      const start = segCenter - SEG_DEG / 2;
      const end = segCenter + SEG_DEG / 2;
      return { i, d: arcPath(center, center, ringRadius, start, end) };
    });
  }, [center, ringRadius]);

  const haloOpacity = useSharedValue(0);
  const haloScale = useSharedValue(1);

  useEffect(() => {
    const target = isWeekComplete ? 1 : 0;
    haloOpacity.set(reducedMotion ? target : withTiming(target, {
      duration: 500,
      easing: Easing.bezier(0.23, 1, 0.32, 1),
    }));
    return () => cancelAnimation(haloOpacity);
  }, [haloOpacity, isWeekComplete, reducedMotion]);

  useEffect(() => {
    if (!isWeekComplete || !pulseWhenComplete || reducedMotion || !screenActive) {
      haloScale.set(1);
      return;
    }
    haloScale.set(withRepeat(withTiming(1.04, {
      duration: 1700,
      easing: Easing.bezier(0.77, 0, 0.175, 1),
    }), -1, true));
    return () => cancelAnimation(haloScale);
  }, [isWeekComplete, pulseWhenComplete, reducedMotion, screenActive, haloScale]);
  const haloProps = useAnimatedProps(() => ({ opacity: haloOpacity.get() }));
  const haloStyle = useAnimatedStyle(() => ({ transform: [{ scale: haloScale.get() }] }));

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          width: canvasSize,
          height: canvasSize,
        },
        haloStyle,
        style,
      ]}
    >
      <Svg
        width={canvasSize}
        height={canvasSize}
        style={StyleSheet.absoluteFill}
      >
        <AnimatedCircle
          cx={center}
          cy={center}
          r={ringRadius}
          stroke={haloColor}
          strokeWidth={ringStroke + 6}
          fill="none"
          animatedProps={haloProps}
        />
        {segmentPaths.map((seg) => (
          <Path
            key={`bg-${seg.i}`}
            d={seg.d}
            stroke={arcEmptyColor}
            strokeWidth={ringStroke}
            strokeLinecap="round"
            fill="none"
          />
        ))}
        {segmentPaths.map((seg) => (
          <WeekSegment
            key={`fill-${seg.i}`}
            d={seg.d}
            on={days[seg.i]}
            index={seg.i}
            strokeWidth={ringStroke}
            reducedMotion={reducedMotion}
          />
        ))}
      </Svg>
      <View style={styles.content}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
