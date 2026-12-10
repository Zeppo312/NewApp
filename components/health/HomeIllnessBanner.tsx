import { ThemedText } from '@/components/ThemedText';
import { PeriodNavigationButton } from '@/components/ui/period-navigation-button';
import { CONTENT_LAYOUT, PRIMARY } from '@/constants/DesignGuide';
import { TYPOGRAPHY } from '@/constants/Typography';
import { useLocale } from '@/contexts/LocaleContext';
import { episodeDurationDays, type HealthEntry, type HealthEntryType, type IllnessEpisode } from '@/lib/babyHealth';
import { getActiveIllnessEpisode, getLatestTemperature } from '@/lib/babyHealthData';
import { createBabyHealthTranslator, formatTemperature } from '@/lib/babyHealthTranslations';
import { useFocusEffect } from '@/lib/navigation/useFocusEffect';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { HEALTH_COLORS, IconCircle, TintedGlass, useHealthPalette } from './healthUi';

/**
 * Kleiner Hinweis auf der Startseite, solange für das aktive Kind ein
 * Krankheits-Modus läuft. Fehler werden still ignoriert (rein informativ).
 */
/** onPress(type) öffnet den Gesundheits-Screen; mit Typ direkt das passende Eintragen-Formular. */
export function HomeIllnessBanner({ babyId, onPress }: { babyId: string | null; onPress: (add?: HealthEntryType) => void }) {
  const { locale, localeTag } = useLocale();
  const t = useMemo(() => createBabyHealthTranslator(locale), [locale]);
  const palette = useHealthPalette();
  const [state, setState] = useState<{ babyId: string; episode: IllnessEpisode; latest: HealthEntry | null } | null>(null);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    if (!babyId) {
      setState(null);
      return undefined;
    }
    void (async () => {
      const episode = await getActiveIllnessEpisode(babyId);
      const active = episode.error ? null : episode.data;
      if (!active) {
        if (!cancelled) setState(null);
        return;
      }
      const latest = await getLatestTemperature(babyId);
      if (!cancelled) setState({ babyId, episode: active, latest: latest.error ? null : latest.data });
    })();
    return () => { cancelled = true; };
  }, [babyId]));

  if (!state || state.babyId !== babyId) return null;
  const body = [
    t('home.banner.body', { title: state.episode.title, day: episodeDurationDays(state.episode) }),
    state.latest?.temperatureC != null
      ? t('home.banner.lastFever', { temp: formatTemperature(state.latest.temperatureC, localeTag) })
      : null,
  ].filter(Boolean).join(' · ');

  return (
    <TintedGlass color={PRIMARY} strong style={styles.card}>
      <View style={styles.inner}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('home.banner.title')}. ${body}`}
            onPress={() => onPress()}
            style={({ pressed }) => [styles.headerTap, pressed && { opacity: 0.7 }]}
          >
            <IconCircle name="cross.case.fill" color={HEALTH_COLORS.temperature} size={44} />
            <View style={styles.text}>
              <ThemedText style={[TYPOGRAPHY.label, { color: palette.accent }]}>{t('home.banner.title')}</ThemedText>
              <ThemedText style={[TYPOGRAPHY.bodySmall, { color: palette.textPrimary }]} numberOfLines={2}>{body}</ThemedText>
            </View>
          </Pressable>
          <PeriodNavigationButton
            direction="next"
            accessibilityLabel={t('screen.title')}
            isDark={palette.isDark}
            color={palette.textSecondary}
            onPress={() => onPress()}
          />
        </View>
        <View style={styles.actions}>
          {ACTIONS.map((action) => (
            <Pressable
              key={action.type}
              accessibilityRole="button"
              accessibilityLabel={t(action.labelKey)}
              onPress={() => onPress(action.type)}
              style={({ pressed }) => [styles.actionTile, pressed && { opacity: 0.7 }]}
            >
              <TintedGlass color={action.color} style={styles.actionCard}>
                <View style={styles.actionInner}>
                  <IconCircle name={action.icon} color={action.color} size={34} />
                  <ThemedText style={[TYPOGRAPHY.caption, styles.actionLabel, { color: palette.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {t(action.labelKey)}
                  </ThemedText>
                </View>
              </TintedGlass>
            </Pressable>
          ))}
        </View>
      </View>
    </TintedGlass>
  );
}

const ACTIONS: { type: HealthEntryType; icon: string; color: string; labelKey: 'quick.temperature' | 'quick.medication' | 'quick.symptom' }[] = [
  { type: 'temperature', icon: 'thermometer.medium', color: HEALTH_COLORS.temperature, labelKey: 'quick.temperature' },
  { type: 'medication', icon: 'pills.fill', color: HEALTH_COLORS.medication, labelKey: 'quick.medication' },
  { type: 'symptom', icon: 'bandage.fill', color: HEALTH_COLORS.symptom, labelKey: 'quick.symptom' },
];

const styles = StyleSheet.create({
  card: { marginBottom: CONTENT_LAYOUT.sectionGap },
  inner: { padding: 14, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  headerTap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1 },
  actions: { flexDirection: 'row', gap: 8 },
  actionTile: { flex: 1 },
  actionCard: { flex: 1 },
  actionInner: { alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 4, minHeight: 76, justifyContent: 'center' },
  actionLabel: { fontWeight: '600', textAlign: 'center', width: '100%' },
});
