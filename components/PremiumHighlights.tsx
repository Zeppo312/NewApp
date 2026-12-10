// Premium-Bereich auf dem Home-Screen — bewusst KEIN Listen-/Kachel-Look:
// ein dunkles, sattes Lila-Panel mit lebendigen Details (wandernder
// Glanz-Sweep, funkelnde Sterne, atmende Icon-Glows) und den Features als
// große, einladende Buttons nebeneinander.
//
// Animationen laufen komplett über den nativen Driver (nur transform/opacity).

import React, { useEffect } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { HomeGlassSurface, androidHomeShadow } from '@/components/ui/home-glass';
import { useFontScale } from '@/lib/fontScaling';
import { LinearGradient } from 'expo-linear-gradient';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useReducedMotion } from 'react-native-reanimated';

export interface PremiumHighlightItem {
  key: string;
  emoji: string;
  title: string;
  /** Wird aktuell nicht gerendert (Panel bewusst kompakt), bleibt für Accessibility. */
  subtitle: string;
  locked?: boolean;
  onPress: () => void;
}

interface Props {
  items: PremiumHighlightItem[];
  onUnlock: () => void;
}

// Halbtransparent, damit der Blur darunter durchscheint — der Lila-Ton bleibt,
// wirkt aber wie getöntes Glas statt wie eine opake Fläche.
export const PREMIUM_PANEL_GRADIENT = [
  'rgba(59,37,102,0.62)',
  'rgba(90,58,158,0.55)',
  'rgba(122,79,201,0.5)',
] as [string, string, string];
export const PREMIUM_GOLD = '#F2CE88';
const PANEL_GRADIENT = PREMIUM_PANEL_GRADIENT;
const GOLD = PREMIUM_GOLD;

/** Funkel-Sterne: Position (in %), Größe und Animations-Timing je Stern. */
const SPARKLES = [
  { left: 8, top: 12, size: 12, duration: 2600, delay: 0 },
  { left: 88, top: 18, size: 10, duration: 3100, delay: 600 },
  { left: 72, top: 6, size: 8, duration: 2300, delay: 1200 },
  { left: 16, top: 78, size: 9, duration: 2900, delay: 300 },
  { left: 92, top: 70, size: 11, duration: 2500, delay: 900 },
] as const;

const Sparkle: React.FC<(typeof SPARKLES)[number] & { animate: boolean }> = ({ left, top, size, duration, delay, animate }) => {
  const glow = React.useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    if (!animate) { glow.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 0, duration: delay, useNativeDriver: true, isInteraction: false }),
        Animated.timing(glow, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [delay, duration, glow, animate]);

  return (
    <Animated.Text
      pointerEvents="none"
      style={[
        styles.sparkle,
        {
          left: `${left}%`,
          top: `${top}%`,
          fontSize: size,
          opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.95] }),
          transform: [
            { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.15] }) },
          ],
        },
      ]}
    >
      ✦
    </Animated.Text>
  );
};

const FeatureButton: React.FC<{ item: PremiumHighlightItem; pulseDelay: number; onUnlock: () => void; animate: boolean }> = ({
  item,
  pulseDelay,
  onUnlock,
  animate,
}) => {
  const { locale } = useLocale();
  const pulse = React.useState(() => new Animated.Value(0))[0];
  const pressScale = React.useState(() => new Animated.Value(1))[0];

  useEffect(() => {
    if (!animate) { pulse.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0, duration: pulseDelay, useNativeDriver: true, isInteraction: false }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, pulseDelay, animate]);

  const animatePress = (toValue: number) =>
    Animated.spring(pressScale, {
      toValue,
      useNativeDriver: true,
      speed: 30,
      bounciness: 6,
    }).start();

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={item.locked ? onUnlock : item.onPress}
      onPressIn={() => animatePress(0.96)}
      onPressOut={() => animatePress(1)}
      accessibilityRole="button"
      accessibilityLabel={item.locked ? `${item.title}, ${{ de: 'Gesperrt', en: 'Locked', es: 'Bloqueado' }[locale]}` : item.title}
      accessibilityHint={item.locked ? { de: 'Abo-Auswahl öffnen', en: 'Open subscription options', es: 'Abrir opciones de suscripción' }[locale] : item.subtitle}
      style={styles.featureTouchable}
    >
      <Animated.View style={[styles.featureButton, { transform: [{ scale: pressScale }] }]}>
        <View style={styles.featureIconWrap}>
          <Animated.View
            style={[
              styles.featureIconGlow,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.7] }),
                transform: [
                  { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) },
                ],
              },
            ]}
          />
          <Text style={styles.featureEmoji} allowFontScaling={false}>
            {item.emoji}
          </Text>
        </View>
        <Text style={styles.featureTitle}>{item.locked ? '🔒 ' : ''}{item.title}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
};

const PremiumHighlights: React.FC<Props> = ({ items, onUnlock }) => {
  const screenActive = useScreenActive();
  const reducedMotion = useReducedMotion();
  const animate = screenActive && !reducedMotion && items.length > 0;
  const hasLockedItems = items.some((item) => item.locked);
  const { locale } = useLocale();
  const { width } = useWindowDimensions();
  // Drei schmale Spalten brechen bei großer Schrift mitten im Wort um —
  // ab ~130 % stapeln wir die Features stattdessen untereinander.
  const isStacked = useFontScale() >= 1.3;
  const shimmer = React.useState(() => new Animated.Value(0))[0];

  // Glanz-Sweep: schmaler Lichtstreifen wandert alle paar Sekunden übers Panel.
  useEffect(() => {
    if (!animate) { shimmer.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(shimmer, { toValue: 1, duration: 3200, useNativeDriver: true, isInteraction: false }),
        Animated.timing(shimmer, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer, animate]);

  if (items.length === 0) return null;

  const sweepTravel = width; // großzügig: von links raus bis rechts raus

  return (
    <View style={styles.wrapper}>
      <View style={styles.panel}>
        <HomeGlassSurface
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          intensity={40}
          tint="dark"
        />
        <LinearGradient
          colors={PANEL_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.shimmerStrip,
            {
              transform: [
                {
                  translateX: shimmer.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-160, sweepTravel],
                  }),
                },
                { rotate: '18deg' },
              ],
            },
          ]}
        >
          <LinearGradient
            colors={['transparent', 'rgba(255,255,255,0.16)', 'transparent']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        {SPARKLES.map((sparkle) => (
          <Sparkle key={`${sparkle.left}-${sparkle.top}`} {...sparkle} animate={animate} />
        ))}

        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>
              {hasLockedItems ? '🔒 ' : ''}Lotti <Text style={styles.headerTitleAccent}>Premium</Text>
            </Text>
            <Text style={styles.headerSubtitle}>
              {hasLockedItems
                ? { de: 'Mit Lotti Premium freischalten', en: 'Unlock with Lotti Premium', es: 'Desbloquear con Lotti Premium' }[locale]
                : { de: 'Exklusiv für dich freigeschaltet', en: 'Unlocked exclusively for you', es: 'Desbloqueado en exclusiva para ti' }[locale]}
            </Text>
          </View>

          <View style={[styles.featureRow, isStacked ? styles.featureRowStacked : null]}>
            {items.map((item, index) => (
              <FeatureButton key={item.key} item={item} pulseDelay={index * 700} onUnlock={onUnlock} animate={animate} />
            ))}
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 4,
    marginBottom: 16,
    borderRadius: 28,
    shadowColor: '#3B2566',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    ...androidHomeShadow,
  },
  panel: {
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  content: {
    // Keep padding off the clipped backdrop so Android fills the whole panel.
    paddingVertical: 20,
    paddingHorizontal: 18,
  },
  shimmerStrip: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 120,
  },
  sparkle: {
    position: 'absolute',
    color: GOLD,
  },
  header: {
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  headerTitleAccent: {
    color: GOLD,
  },
  headerSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.72)',
    marginTop: 3,
  },
  featureRow: {
    flexDirection: 'row',
    gap: 12,
  },
  featureRowStacked: {
    flexDirection: 'column',
  },
  featureTouchable: {
    flex: 1,
  },
  featureButton: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    borderRadius: 22,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  featureIconWrap: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  featureIconGlow: {
    // Kein absoluteFillObject — in RN 0.86 entfernt (zur Laufzeit undefined).
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 28,
    backgroundColor: 'rgba(242,206,136,0.45)',
  },
  featureEmoji: {
    fontSize: 30,
  },
  featureTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
});

export default PremiumHighlights;
