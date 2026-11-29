/**
 * Wochenmoment — sanfter Wochenrückblick + Lotti-Reise.
 *
 * Aufbau:
 *   1) „Eure Woche" — Mo–So mit Herz-Status pro Tag + kleine Stats
 *   2) Bereichs-Tiles (Essen / Pflege / Schlaf der Woche)
 *   3) Lotti-Sammlung — kompakte Vorschau, ausklappbar
 *   4) Lotti-Reise — aktuelle Stufe als Reise-Moment
 *   5) Abschlusssatz
 *
 * Ton bleibt soft: kein Druck, keine negative Sprache.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { ContentCard } from '@/components/ui/content-card';
import * as Haptics from 'expo-haptics';
import { ThemedText } from '@/components/ThemedText';
import { HomeBackground, GlassModalBoundary } from '@/components/ui/home-glass';
import Header from '@/components/Header';
import { Colors } from '@/constants/Colors';
import { useAdaptiveColors } from '@/hooks/useAdaptiveColors';
import { useLottiWeek } from '@/hooks/useLottiWeek';
import { useLottiLevel } from '@/hooks/useLottiLevel';
import { useWeekHeartsClaim } from '@/hooks/useWeekHeartsClaim';
import { useLottiAvatarChoice } from '@/hooks/useLottiAvatarChoice';
import { LottiJourneyMap } from '@/components/LottiJourneyMap';
import { LottiCollection } from '@/components/LottiCollection';
import { WochenkarteStory } from '@/components/WochenkarteStory';
import { babyImageForLevel } from '@/lib/lottiBabyImages';
import {
  LOTTI_LEVELS,
  type DayCounts,
  type DayPointBreakdown,
} from '@/lib/lottiPoints';
import { LockedFeatureScreen } from '@/components/LockedFeatureScreen';
import { useFeatureAccess } from '@/lib/entitlements';
import { useFontScale } from '@/lib/fontScaling';
import { useLocale } from '@/contexts/LocaleContext';
import {
  formatWeeklyMomentDuration,
  formatWeeklyMomentRange,
  getLocalizedLottiLevels,
  translateWeeklyMomentText,
  WEEKLY_MOMENT_DAY_NAMES,
  WEEKLY_MOMENT_DAY_SHORT_NAMES,
  type WeeklyMomentTranslationKey,
} from '@/lib/weeklyMomentTranslations';

const ACCENT_PURPLE = '#5E3DB3';
const POINTS_NOUN = 'Herzen';

const DAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

const formatRange = (start: Date, end: Date) => {
  const sameMonth = start.getMonth() === end.getMonth();
  const dayMonth = (d: Date) =>
    `${d.getDate()}. ${d.toLocaleString('de-DE', { month: 'long' })}`;
  const dayOnly = (d: Date) => `${d.getDate()}.`;
  if (sameMonth) {
    return `${dayOnly(start)}–${dayMonth(end)}`;
  }
  return `${dayMonth(start)} – ${dayMonth(end)}`;
};

const formatHoursMinutes = (totalMinutes: number) => {
  if (totalMinutes <= 0) return null;
  const h = Math.floor(totalMinutes / 60);
  const m = Math.round(totalMinutes % 60);
  if (h <= 0) return `${m} Min`;
  if (m === 0) return `${h} Std`;
  return `${h} Std ${m} Min`;
};

// Abo-Gate: in Lotti Lite ist dieses Feature gesperrt (lib/entitlements.ts).
export default function WochenmomentScreen() {
  const access = useFeatureAccess('wochenmomente');

  if (access.hasAccess === null) return null;
  if (!access.hasAccess) {
    return <LockedFeatureScreen feature="wochenmomente" />;
  }

  return <WochenmomentScreenContent />;
}

function WochenmomentScreenContent() {
  const { locale, localeTag } = useLocale();
  const t = (key: WeeklyMomentTranslationKey, params?: Record<string, string | number>) =>
    translateWeeklyMomentText(locale, key, params);
  const adaptiveColors = useAdaptiveColors();
  // Bei großer Schrift steht „Ansehen“ unter dem Banner-Text statt daneben,
  // und die drei Bereichs-Kacheln werden zu Zeilen (sonst brechen die
  // Bezeichnungen mitten im Wort um).
  const stackForLargeText = useFontScale() >= 1.3;
  const {
    areas,
    counts,
    activeDays,
    totalSleepMinutes,
    weekStart,
    weekEnd,
    days,
    todayIndex,
    weekPoints,
    dayBuckets,
    dayPoints,
  } = useLottiWeek();
  const { totalPoints, level, levelJustIncreased } = useLottiLevel();
  const heartsClaim = useWeekHeartsClaim(weekStart, weekPoints);
  const { chosenLevel } = useLottiAvatarChoice();
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);
  const [storyVisible, setStoryVisible] = useState(false);
  const chosenAvatarImage = useMemo(
    () =>
      chosenLevel !== null && chosenLevel <= level.level
        ? babyImageForLevel(chosenLevel)
        : undefined,
    [chosenLevel, level.level],
  );

  const isWeekComplete =
    activeDays >= 7 || (todayIndex === 6 && activeDays >= 3);

  const isDark =
    adaptiveColors.effectiveScheme === 'dark' || adaptiveColors.isDarkBackground;
  const textPrimary = isDark ? Colors.dark.textPrimary : '#5C4033';
  const textSecondary = isDark ? Colors.dark.textSecondary : '#7D5A50';
  const textTertiary = isDark ? Colors.dark.textTertiary : '#9C8178';

  const cardContainerBg = isDark
    ? 'rgba(255, 255, 255, 0.04)'
    : 'rgba(255, 255, 255, 0.22)';
  const cardBorder = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(255, 255, 255, 0.55)';

  const tileBg = isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(94, 61, 179, 0.08)';
  const tileBorder = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(94, 61, 179, 0.20)';

  const sleepTotal = formatWeeklyMomentDuration(locale, totalSleepMinutes);
  const sleepRange = `${weekStart.toLocaleDateString(localeTag, { weekday: 'short', day: 'numeric', month: 'short' })} – ${weekEnd.toLocaleDateString(localeTag, { weekday: 'short', day: 'numeric', month: 'short' })}`;
  const localizedLevels = getLocalizedLottiLevels(locale);
  const localizedLevel = {
    ...level,
    name: localizedLevels[level.level - 1]?.name ?? level.name,
    nextLevelName: level.nextLevelName ? localizedLevels[level.level]?.name ?? level.nextLevelName : level.nextLevelName,
  };

  return (
    <HomeBackground style={styles.background}>
      <StatusBar hidden />
      <SafeAreaView style={styles.safeArea}>
        <Header
          title={t('screen.title')}
          subtitle={formatWeeklyMomentRange(locale, weekStart, weekEnd)}
          showBackButton
          showBabySwitcher={false}
        />

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* 0) Wochenkarte / Story-Einstieg */}
          <Pressable
            onPress={() => setStoryVisible(true)}
            style={({ pressed }) => [
              styles.storyBanner,
              isWeekComplete
                ? styles.storyBannerReady
                : {
                    backgroundColor: tileBg,
                    borderColor: tileBorder,
                  },
              pressed ? { opacity: 0.85 } : null,
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('card.reviewAccessibility')}
          >
            <ThemedText adaptive={false} style={styles.storyBannerEmoji}>
              ✨
            </ThemedText>
            <ThemedText
              adaptive={false}
              style={[
                styles.storyBannerText,
                { color: isWeekComplete ? '#FFFFFF' : ACCENT_PURPLE },
              ]}
            >
              {isWeekComplete
                ? t('story.ready')
                : t('story.open')}
            </ThemedText>
            <ThemedText
              adaptive={false}
              style={[
                styles.storyBannerCta,
                stackForLargeText && styles.storyBannerCtaStacked,
                { color: isWeekComplete ? '#FFFFFF' : ACCENT_PURPLE },
              ]}
            >
              {t('action.view')}
            </ThemedText>
          </Pressable>

          {/* 1) Eure Woche */}
          <EureWocheCard
            days={days}
            todayIndex={todayIndex}
            activeDays={activeDays}
            weekPoints={weekPoints}
            heartsClaim={heartsClaim}
            onDayPress={setSelectedDayIndex}
            sleepRange={sleepRange}
            isDark={isDark}
            cardBg={cardContainerBg}
            cardBorder={cardBorder}
            textPrimary={textPrimary}
            textSecondary={textSecondary}
            textTertiary={textTertiary}
          />

          {/* 2) Bereichs-Tiles */}
          <View style={[styles.tilesRow, stackForLargeText && styles.tilesColumn]}>
            <AreaTile
              emoji="🍼"
              count={counts.feeding}
              singular={t('area.feeding.one')}
              plural={t('area.feeding.other')}
              active={areas.feeding}
              tileBg={tileBg}
              tileBorder={tileBorder}
              textSecondary={textSecondary}
              stacked={stackForLargeText}
            />
            <AreaTile
              emoji="🤍"
              count={counts.care}
              singular={t('area.care.one')}
              plural={t('area.care.other')}
              active={areas.care}
              tileBg={tileBg}
              tileBorder={tileBorder}
              textSecondary={textSecondary}
              stacked={stackForLargeText}
            />
            <AreaTile
              emoji="🌙"
              count={counts.sleep}
              singular={t('area.sleep.one')}
              plural={t('area.sleep.other')}
              active={areas.sleep}
              tileBg={tileBg}
              tileBorder={tileBorder}
              textSecondary={textSecondary}
              stacked={stackForLargeText}
            />
          </View>

          {sleepTotal ? (
            <View
              style={[
                styles.sleepTotalRow,
                { backgroundColor: tileBg, borderColor: tileBorder },
              ]}
            >
              <ThemedText adaptive={false} style={styles.sleepTotalEmoji}>
                🌙
              </ThemedText>
              <View style={styles.sleepTotalTextWrap}>
                <ThemedText
                  adaptive={false}
                  style={[styles.sleepTotalLabel, { color: textTertiary }]}
                >
                  {t('sleep.total')}
                </ThemedText>
                <ThemedText
                  adaptive={false}
                  style={[styles.sleepTotalValue, { color: textPrimary }]}
                >
                  {sleepTotal}
                </ThemedText>
              </View>
            </View>
          ) : null}

          {/* 3) Lotti-Sammlung — bewusst vor der Reise, damit sie nicht
              unter der großen Karte verschwindet */}
          <LottiCollection
            currentLevel={level.level}
            isDark={isDark}
            textPrimary={textPrimary}
            textSecondary={textSecondary}
            textTertiary={textTertiary}
          />

          {/* 4) Lotti-Reise */}
          <LottiJourneyMap
            levels={localizedLevels}
            currentLevel={level.level}
            totalPoints={totalPoints}
            pointsToNext={level.pointsToNext}
            nextLevelName={localizedLevel.nextLevelName}
            progressFraction={level.progressFraction}
            avatarState={{ image: chosenAvatarImage, levelJustIncreased }}
          />

          <ThemedText
            adaptive={false}
            style={[styles.closing, { color: textTertiary }]}
          >
            {t('closing')}
          </ThemedText>
        </ScrollView>

        <WochenkarteStory
          visible={storyVisible}
          onClose={() => setStoryVisible(false)}
          data={{
            weekStart,
            weekEnd,
            counts,
            activeDays,
            totalSleepMinutes,
            weekPoints,
            dayBuckets,
            dayPoints,
            level: localizedLevel,
            totalPoints,
          }}
        />

        <DayDetailSheet
          dayIndex={selectedDayIndex}
          weekStart={weekStart}
          todayIndex={todayIndex}
          buckets={selectedDayIndex !== null ? dayBuckets[selectedDayIndex] : null}
          points={selectedDayIndex !== null ? dayPoints[selectedDayIndex] : null}
          onClose={() => setSelectedDayIndex(null)}
          isDark={isDark}
          textPrimary={textPrimary}
          textSecondary={textSecondary}
          textTertiary={textTertiary}
        />
      </SafeAreaView>
    </HomeBackground>
  );
}

/* -------------------------------------------------------------- */
/* Eure Woche — Mo–So mit Herz-Status                              */
/* -------------------------------------------------------------- */

type EureWocheProps = {
  days: boolean[];
  todayIndex: number;
  activeDays: number;
  weekPoints: number;
  heartsClaim: ReturnType<typeof useWeekHeartsClaim>;
  onDayPress: (index: number) => void;
  sleepRange: string;
  isDark: boolean;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
};

function EureWocheCard({
  days,
  todayIndex,
  activeDays,
  weekPoints,
  heartsClaim,
  onDayPress,
  isDark,
  cardBg,
  cardBorder,
  textPrimary,
  textSecondary,
  textTertiary,
}: EureWocheProps) {
  const { locale } = useLocale();
  const t = (key: WeeklyMomentTranslationKey, params?: Record<string, string | number>) => translateWeeklyMomentText(locale, key, params);
  const dayLabels = WEEKLY_MOMENT_DAY_SHORT_NAMES[locale];
  const heartFilled = ACCENT_PURPLE;
  const heartEmptyBg = isDark
    ? 'rgba(255,255,255,0.06)'
    : 'rgba(94,61,179,0.06)';
  const heartEmptyBorder = isDark
    ? 'rgba(255,255,255,0.20)'
    : 'rgba(94,61,179,0.22)';

  const { claimable, claimedPoints, isLoaded, claim } = heartsClaim;

  // Claim-Animation: Herzchen-Burst + Count-up der eingesammelten Herzen.
  const [burst, setBurst] = useState<{ key: number; amount: number } | null>(
    null,
  );
  const [displayCount, setDisplayCount] = useState(0);
  const [countAnim] = useState(() => new Animated.Value(0));
  const isClaiming = burst !== null;

  useEffect(() => {
    const id = countAnim.addListener(({ value }) =>
      setDisplayCount(Math.round(value)),
    );
    return () => countAnim.removeListener(id);
  }, [countAnim]);

  const handleClaim = async () => {
    const amount = await claim();
    if (amount <= 0) return;
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    }
    setBurst({ key: Date.now(), amount });
    countAnim.setValue(0);
    Animated.timing(countAnim, {
      toValue: amount,
      duration: 1300,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(() => {
      // Burst nach dem Count-up noch kurz stehen lassen, dann aufräumen.
      setTimeout(() => setBurst(null), 700);
    });
  };

  return (
    <ContentCard style={styles.weekBlur}>
      <View
        style={[
          styles.weekCard,
          { backgroundColor: cardBg, borderColor: cardBorder },
        ]}
      >
        <View style={styles.weekHeaderRow}>
          <View style={styles.weekHeaderLeft}>
            <ThemedText adaptive={false} style={styles.weekHeaderEmoji}>
              📅
            </ThemedText>
            <ThemedText
              adaptive={false}
              style={[styles.weekHeaderTitle, { color: textPrimary }]}
            >
              {t('week.title')}
            </ThemedText>
          </View>
          <ThemedText
            adaptive={false}
            style={[styles.weekHeaderRight, { color: ACCENT_PURPLE }]}
          >
            {t('week.activeDays', { count: activeDays })}
          </ThemedText>
        </View>

        <View style={styles.dayChipsRow}>
          {dayLabels.map((label, idx) => {
            const isToday = idx === todayIndex;
            const isOn = days[idx];
            const isFuture = idx > todayIndex && todayIndex !== -1;
            return (
              <Pressable
                key={label}
                style={({ pressed }) => [
                  styles.dayChip,
                  pressed ? { opacity: 0.7, transform: [{ scale: 0.94 }] } : null,
                ]}
                onPress={() => onDayPress(idx)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('day.accessibility', { day: label })}
              >
                <ThemedText
                  adaptive={false}
                  style={[
                    styles.dayChipLabel,
                    {
                      color: isToday ? ACCENT_PURPLE : textTertiary,
                      fontWeight: isToday ? '800' : '600',
                    },
                  ]}
                >
                  {label}
                </ThemedText>
                <View
                  style={[
                    styles.dayChipCircle,
                    {
                      backgroundColor: isOn ? heartFilled : heartEmptyBg,
                      borderColor: isOn
                        ? heartFilled
                        : isToday
                          ? ACCENT_PURPLE
                          : heartEmptyBorder,
                      borderStyle: isFuture && !isOn ? 'dashed' : 'solid',
                    },
                  ]}
                >
                  <ThemedText
                    adaptive={false}
                    style={[
                      styles.dayChipHeart,
                      {
                        color: isOn
                          ? '#FFFFFF'
                          : isToday
                            ? ACCENT_PURPLE
                            : heartEmptyBorder,
                      },
                    ]}
                  >
                    ♥
                  </ThemedText>
                </View>
              </Pressable>
            );
          })}
        </View>

        {isClaiming ? (
          <View style={[styles.weekFooterRow, styles.claimCountRow]}>
            <ThemedText
              adaptive={false}
              style={[styles.claimCountText, { color: ACCENT_PURPLE }]}
            >
              {t('points.collected', { count: displayCount })}
            </ThemedText>
          </View>
        ) : isLoaded && claimable > 0 ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleClaim}
            style={[styles.claimButton, { backgroundColor: ACCENT_PURPLE }]}
            accessibilityRole="button"
            accessibilityLabel={t('points.collect', { count: claimable })}
          >
            <ThemedText adaptive={false} style={styles.claimButtonText}>
              {t('points.collect', { count: claimable })}
            </ThemedText>
          </TouchableOpacity>
        ) : (
          <View style={styles.weekFooterRow}>
            <ThemedText
              adaptive={false}
              style={[styles.weekFooterText, { color: textSecondary }]}
            >
              {t('week.thisWeek')}
            </ThemedText>
            <ThemedText
              adaptive={false}
              style={[styles.weekFooterPoints, { color: ACCENT_PURPLE }]}
            >
              {claimedPoints > 0
                ? t('points.collected', { count: claimedPoints })
                : `+${weekPoints} ${t('points.hearts')}`}
            </ThemedText>
          </View>
        )}

        {burst ? <HeartBurst burstKey={burst.key} /> : null}
      </View>
    </ContentCard>
  );
}

/* -------------------------------------------------------------- */
/* Herzchen-Burst — kleine Herzen steigen beim Einsammeln auf      */
/* -------------------------------------------------------------- */

const BURST_HEART_COUNT = 12;

function HeartBurst({ burstKey }: { burstKey: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: BURST_HEART_COUNT }).map((_, i) => (
        <FloatingHeart key={`${burstKey}-${i}`} index={i} />
      ))}
    </View>
  );
}

function FloatingHeart({ index }: { index: number }) {
  const [progress] = useState(() => new Animated.Value(0));
  const [config] = useState(() => ({
    leftPct: 8 + Math.random() * 84,
    delay: index * 55 + Math.random() * 90,
    driftX: (Math.random() - 0.5) * 46,
    rise: 90 + Math.random() * 70,
    size: 13 + Math.random() * 9,
    duration: 950 + Math.random() * 500,
  }));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: config.duration,
      delay: config.delay,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [progress, config]);

  return (
    <Animated.Text
      style={[
        styles.floatingHeart,
        {
          left: `${config.leftPct}%`,
          fontSize: config.size,
          opacity: progress.interpolate({
            inputRange: [0, 0.12, 0.75, 1],
            outputRange: [0, 1, 1, 0],
          }),
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -config.rise],
              }),
            },
            {
              translateX: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, config.driftX],
              }),
            },
            {
              scale: progress.interpolate({
                inputRange: [0, 0.2, 1],
                outputRange: [0.5, 1, 1],
              }),
            },
          ],
        },
      ]}
    >
      💜
    </Animated.Text>
  );
}

/* -------------------------------------------------------------- */
/* Day-Detail-Sheet — Momente + Herzen eines Tages                 */
/* -------------------------------------------------------------- */

const DAY_NAMES = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];

function DayDetailSheet({
  dayIndex,
  weekStart,
  todayIndex,
  buckets,
  points,
  onClose,
  isDark,
  textPrimary,
  textSecondary,
  textTertiary,
}: {
  dayIndex: number | null;
  weekStart: Date;
  todayIndex: number;
  buckets: DayCounts | null;
  points: DayPointBreakdown | null;
  onClose: () => void;
  isDark: boolean;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
}) {
  const { locale, localeTag } = useLocale();
  const t = (key: WeeklyMomentTranslationKey, params?: Record<string, string | number>) => translateWeeklyMomentText(locale, key, params);
  const dayNames = WEEKLY_MOMENT_DAY_NAMES[locale];
  if (dayIndex === null || !buckets || !points) {
    return (
      <Modal visible={false} transparent animationType="slide">
        <GlassModalBoundary>
          <View />
        </GlassModalBoundary>
      </Modal>
    );
  }

  const date = new Date(weekStart);
  date.setDate(date.getDate() + dayIndex);
  const dateLabel = `${dayNames[dayIndex]}, ${date.toLocaleDateString(localeTag, { day: 'numeric', month: 'long' })}`;

  const isToday = dayIndex === todayIndex;
  const isFuture = todayIndex !== -1 && dayIndex > todayIndex;
  const totalMoments =
    buckets.feedingCount + buckets.careCount + buckets.sleepCount;

  const rows: { emoji: string; label: string; count: number; pts: number }[] = [
    {
      emoji: '🍼',
      label: t(buckets.feedingCount === 1 ? 'area.feeding.one' : 'area.feeding.other'),
      count: buckets.feedingCount,
      pts: points.feeding,
    },
    {
      emoji: '🤍',
      label: t(buckets.careCount === 1 ? 'area.care.one' : 'area.care.other'),
      count: buckets.careCount,
      pts: points.care,
    },
    {
      emoji: '🌙',
      label: t(buckets.sleepCount === 1 ? 'area.sleep.one' : 'area.sleep.other'),
      count: buckets.sleepCount,
      pts: points.sleep,
    },
  ].filter((row) => row.count > 0);

  const emptyMessage = isFuture
    ? t('day.futureEmpty')
    : isToday
      ? t('day.todayEmpty')
      : t('day.pastEmpty');

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <GlassModalBoundary>
        <Pressable style={styles.sheetBackdrop} onPress={onClose}>
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={styles.sheetWrapper}
          >
            <BlurView
              {...(Platform.OS === 'android'
                ? { blurMethod: 'none' as const }
                : {})}
              intensity={30}
              tint={isDark ? 'dark' : 'light'}
              style={styles.sheetBlur}
            >
              <View
                style={[
                  styles.sheetCard,
                  {
                    backgroundColor: isDark
                      ? 'rgba(24,20,30,0.88)'
                      : 'rgba(255,255,255,0.94)',
                    borderColor: isDark
                      ? 'rgba(255,255,255,0.16)'
                      : 'rgba(255,255,255,0.82)',
                  },
                ]}
              >
                <View style={styles.sheetHandle} />
                <View style={styles.sheetHeaderRow}>
                  <View style={styles.sheetHeaderText}>
                    <ThemedText adaptive={false} style={styles.sheetKicker}>
                      {isToday ? t('day.today') : dayNames[dayIndex]}
                    </ThemedText>
                    <ThemedText
                      adaptive={false}
                      style={[styles.sheetTitle, { color: textPrimary }]}
                    >
                      {dateLabel}
                    </ThemedText>
                  </View>
                  {totalMoments > 0 ? (
                    <View style={styles.sheetPointsBadge}>
                      <ThemedText
                        adaptive={false}
                        style={styles.sheetPointsBadgeText}
                      >
                        +{points.total} {t('points.hearts')}
                      </ThemedText>
                    </View>
                  ) : null}
                </View>

                {totalMoments === 0 ? (
                  <ThemedText
                    adaptive={false}
                    style={[styles.sheetEmpty, { color: textSecondary }]}
                  >
                    {emptyMessage}
                  </ThemedText>
                ) : (
                  <View style={styles.sheetRows}>
                    {rows.map((row) => (
                      <View key={row.label} style={styles.sheetRow}>
                        <ThemedText adaptive={false} style={styles.sheetRowEmoji}>
                          {row.emoji}
                        </ThemedText>
                        <ThemedText
                          adaptive={false}
                          style={[styles.sheetRowLabel, { color: textPrimary }]}
                        >
                          {row.count} {row.label}
                        </ThemedText>
                        <ThemedText
                          adaptive={false}
                          style={[styles.sheetRowPoints, { color: ACCENT_PURPLE }]}
                        >
                          +{row.pts}
                        </ThemedText>
                      </View>
                    ))}
                    {points.bonus > 0 ? (
                      <View style={styles.sheetRow}>
                        <ThemedText adaptive={false} style={styles.sheetRowEmoji}>
                          ✨
                        </ThemedText>
                        <ThemedText
                          adaptive={false}
                          style={[styles.sheetRowLabel, { color: textPrimary }]}
                        >
                          {t('day.bonus')}
                          {buckets.feedingCount > 0 &&
                          buckets.careCount > 0 &&
                          buckets.sleepCount > 0
                            ? t('day.allAreasBonus')
                            : ''}
                        </ThemedText>
                        <ThemedText
                          adaptive={false}
                          style={[styles.sheetRowPoints, { color: ACCENT_PURPLE }]}
                        >
                          +{points.bonus}
                        </ThemedText>
                      </View>
                    ) : null}
                  </View>
                )}

                <Pressable onPress={onClose} style={styles.sheetCloseButton}>
                  <ThemedText adaptive={false} style={styles.sheetCloseText}>
                    {t('journey.close')}
                  </ThemedText>
                </Pressable>
              </View>
            </BlurView>
          </Pressable>
        </Pressable>
      </GlassModalBoundary>
    </Modal>
  );
}

/* -------------------------------------------------------------- */
/* Bereichs-Tile                                                  */
/* -------------------------------------------------------------- */

function AreaTile({
  emoji,
  count,
  singular,
  plural,
  active,
  tileBg,
  tileBorder,
  textSecondary,
  stacked,
}: {
  emoji: string;
  count: number;
  singular: string;
  plural: string;
  active: boolean;
  tileBg: string;
  tileBorder: string;
  textSecondary: string;
  stacked: boolean;
}) {
  return (
    <View
      style={[
        styles.tile,
        stacked && styles.tileStacked,
        {
          backgroundColor: tileBg,
          borderColor: tileBorder,
          opacity: active ? 1 : 0.65,
        },
      ]}
    >
      <ThemedText adaptive={false} style={[styles.tileEmoji, stacked && styles.tileStackedReset]}>
        {emoji}
      </ThemedText>
      <ThemedText
        adaptive={false}
        style={[styles.tileValue, stacked && styles.tileStackedReset, { color: ACCENT_PURPLE }]}
      >
        {count}
      </ThemedText>
      <ThemedText
        adaptive={false}
        style={[styles.tileLabel, stacked && styles.tileLabelStacked, { color: textSecondary }]}
      >
        {count === 1 ? singular : plural}
      </ThemedText>
    </View>
  );
}

/* -------------------------------------------------------------- */
/* Styles                                                         */
/* -------------------------------------------------------------- */

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: '#f5eee0',
  },
  safeArea: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 60,
  },
  // Story-Banner
  storyBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  storyBannerReady: {
    backgroundColor: ACCENT_PURPLE,
    borderColor: ACCENT_PURPLE,
    shadowColor: '#5E3DB3',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  storyBannerEmoji: {
    fontSize: 16,
  },
  storyBannerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  storyBannerCta: {
    fontSize: 13,
    fontWeight: '800',
  },
  storyBannerCtaStacked: {
    width: '100%',
    textAlign: 'right',
  },

  // Eure Woche
  weekBlur: {
    borderRadius: 22,
    overflow: 'hidden',
    marginBottom: 14,
  },
  weekCard: {
    borderRadius: 22,
    borderWidth: 1.5,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 14,
  },
  weekHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  weekHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  weekHeaderEmoji: {
    fontSize: 18,
  },
  weekHeaderTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  weekHeaderRight: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.1,
    flexShrink: 1,
    textAlign: 'right',
  },
  dayChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  dayChip: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  dayChipLabel: {
    fontSize: 11,
    letterSpacing: 0.2,
  },
  dayChipCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipHeart: {
    fontSize: 14,
    lineHeight: 16,
  },
  weekFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(94, 61, 179, 0.15)',
  },
  weekFooterText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  weekFooterPoints: {
    fontSize: 13,
    fontWeight: '800',
  },
  claimButton: {
    marginTop: 2,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#5E3DB3',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 4,
  },
  claimButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  claimCountRow: {
    justifyContent: 'center',
  },
  claimCountText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  floatingHeart: {
    position: 'absolute',
    bottom: 10,
  },

  // Tiles
  tilesRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  tile: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  tilesColumn: {
    flexDirection: 'column',
  },
  tileStacked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  tileStackedReset: {
    marginBottom: 0,
  },
  tileLabelStacked: {
    flex: 1,
    textAlign: 'left',
  },
  tileEmoji: {
    fontSize: 22,
    marginBottom: 6,
  },
  tileValue: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  tileLabel: {
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '500',
  },
  sleepTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 22,
  },
  sleepTotalEmoji: {
    fontSize: 22,
  },
  sleepTotalTextWrap: {
    flex: 1,
  },
  sleepTotalLabel: {
    fontSize: 12,
    marginBottom: 2,
  },
  sleepTotalValue: {
    fontSize: 16,
    fontWeight: '700',
  },

  // Day-Detail-Sheet
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.34)',
  },
  sheetWrapper: {
    paddingHorizontal: 12,
    paddingBottom: 24,
  },
  sheetBlur: {
    borderRadius: 26,
    overflow: 'hidden',
  },
  sheetCard: {
    borderRadius: 26,
    borderWidth: 1.5,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    gap: 14,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(94,61,179,0.24)',
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  sheetKicker: {
    color: ACCENT_PURPLE,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  sheetTitle: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '800',
  },
  sheetPointsBadge: {
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: 'rgba(94,61,179,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(94,61,179,0.20)',
  },
  sheetPointsBadgeText: {
    color: ACCENT_PURPLE,
    fontSize: 12.5,
    fontWeight: '800',
  },
  sheetEmpty: {
    fontSize: 14.5,
    lineHeight: 21,
    fontWeight: '500',
  },
  sheetRows: {
    gap: 10,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sheetRowEmoji: {
    fontSize: 18,
    width: 26,
    textAlign: 'center',
  },
  sheetRowLabel: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
  },
  sheetRowPoints: {
    fontSize: 14,
    fontWeight: '800',
  },
  sheetCloseButton: {
    alignSelf: 'flex-end',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: 'rgba(94,61,179,0.10)',
  },
  sheetCloseText: {
    color: ACCENT_PURPLE,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '800',
  },

  // Closing
  closing: {
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
    paddingHorizontal: 4,
    marginTop: 18,
  },
});
