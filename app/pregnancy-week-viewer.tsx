import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { useLocale } from '@/contexts/LocaleContext';
import {
  getLocalizedBabySizeForWeek,
  translateBabySizeText,
  type BabySizeTranslationKey,
} from '@/lib/babySizeTranslations';
import {
  CC_BY_LICENSE_URL,
  FETAL_HEAD_ATLAS_URL,
  FETUS_VIEWER_FIRST_WEEK,
  FETUS_VIEWER_LAST_WEEK,
  MAKEHUMAN_LICENSE_URL,
  getFetusWeekImage,
} from '@/lib/fetusWeekImages';
import { getFetusModel } from '@/lib/fetusModels';

// three.js erst laden, wenn die 3D-Ansicht wirklich geöffnet wird
const Fetus3DView = lazy(() => import('@/components/fetus3d/Fetus3DView'));

const WEEKS = Array.from(
  { length: FETUS_VIEWER_LAST_WEEK - FETUS_VIEWER_FIRST_WEEK + 1 },
  (_, i) => FETUS_VIEWER_FIRST_WEEK + i,
);
const clampWeek = (w: number) => Math.min(Math.max(w, FETUS_VIEWER_FIRST_WEEK), FETUS_VIEWER_LAST_WEEK);

// Farben für den Wochen-Viewer und den separaten 3D-Betrachtungsmodus.
const BG = '#1b1210';
const ARTWORK_BG = '#f8e5cf';
const CHIP = 'rgba(244, 233, 224, 0.94)';
const CHIP_TEXT = '#2a1d18';
const SHEET_BG = '#f6ede6';

/** Vollbild-Ansicht mit Illustrationen der Schwangerschaftswochen. */
export default function PregnancyWeekViewer() {
  const { locale } = useLocale();
  const t = useCallback(
    (key: BabySizeTranslationKey, params?: Record<string, string | number>) => translateBabySizeText(locale, key, params),
    [locale],
  );
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{ week?: string }>();
  const initialWeek = clampWeek(Number.parseInt(String(params.week ?? ''), 10) || 12);

  const [week, setWeek] = useState(initialWeek);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [show3D, setShow3D] = useState(false);
  const listRef = useRef<FlatList<number>>(null);
  const [sheetAnim] = useState(() => new Animated.Value(0));

  const goTo = useCallback((w: number, animated = true) => {
    const target = clampWeek(w);
    listRef.current?.scrollToIndex({ index: target - FETUS_VIEWER_FIRST_WEEK, animated });
    setWeek(target);
    void Haptics.selectionAsync().catch(() => {});
  }, []);

  const onMomentumEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, e.nativeEvent.layoutMeasurement.width));
    const w = clampWeek(index + FETUS_VIEWER_FIRST_WEEK);
    setWeek((prev) => {
      if (prev !== w) void Haptics.selectionAsync().catch(() => {});
      return w;
    });
  }, []);

  const openSheet = useCallback((sources = false) => {
    setShowSources(sources);
    setSheetOpen(true);
  }, []);

  useEffect(() => {
    Animated.spring(sheetAnim, {
      toValue: sheetOpen ? 1 : 0,
      useNativeDriver: true,
      damping: 22,
      stiffness: 220,
      mass: 0.9,
    }).start();
  }, [sheetOpen, sheetAnim]);

  const info = useMemo(() => getLocalizedBabySizeForWeek(locale, week), [locale, week]);
  const current = getFetusWeekImage(week);
  const lightArtwork = current.source.kind === 'makehuman';
  const model = getFetusModel(week);
  const sheetHeight = Math.min(height * 0.66, 560);

  const renderItem = useCallback(
    ({ item }: { item: number }) => (
      <Image
        source={getFetusWeekImage(item).image}
        style={{ width, height }}
        contentFit="cover"
        transition={120}
        accessibilityIgnoresInvertColors
        accessibilityLabel={t('viewer.sheetTitle', { week: item })}
      />
    ),
    [width, height, t],
  );

  return (
    <View style={[styles.root, lightArtwork && styles.lightArtworkBackground]}>
      <Stack.Screen options={{ headerShown: false, animation: 'fade', gestureEnabled: true }} />
      <StatusBar style={lightArtwork ? 'dark' : 'light'} />

      <FlatList
        ref={listRef}
        data={WEEKS}
        keyExtractor={(w) => String(w)}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={initialWeek - FETUS_VIEWER_FIRST_WEEK}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onMomentumScrollEnd={onMomentumEnd}
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        removeClippedSubviews
        scrollEnabled={!sheetOpen && !show3D}
      />

      {show3D && model != null && (
        <View style={StyleSheet.absoluteFill}>
          <Suspense fallback={<View style={[styles.root, styles.lightArtworkBackground, styles.center]}><ActivityIndicator color="#855845" /></View>}>
            <Fetus3DView key={model} model={model} week={week} loadErrorLabel={t('viewer.3dLoadError')} />
          </Suspense>
          <View pointerEvents="none" style={[styles.hint3d, { top: insets.top + 20 }]}>
            <Text style={styles.hint3dText}>{t('viewer.3dHint')}</Text>
          </View>
        </View>
      )}
      {model != null && !show3D && !sheetOpen && (
        <Pressable
          onPress={() => { setShow3D(true); void Haptics.selectionAsync().catch(() => {}); }}
          style={[styles.threeDButton, { top: insets.top + 12 }]}
          accessibilityRole="button"
          accessibilityLabel={t('viewer.3dOpen')}
        >
          <IconSymbol name="cube.transparent" size={16} color={CHIP_TEXT} />
          <Text style={styles.threeDText}>3D</Text>
        </Pressable>
      )}

      {/* Schließen */}
      <Pressable
        onPress={() => (show3D ? setShow3D(false) : router.back())}
        style={[styles.closeButton, { top: insets.top + 12 }]}
        accessibilityRole="button"
        accessibilityLabel={t('viewer.close')}
        hitSlop={10}
      >
        <IconSymbol name="xmark" size={18} color="#fff" weight="bold" />
      </Pressable>

      {!show3D && (<>
      {/* Öffnen */}
      <Pressable
        onPress={() => openSheet(false)}
        style={[styles.openRow, { bottom: insets.bottom + 118 }]}
        accessibilityRole="button"
        accessibilityLabel={t('viewer.open')}
      >
        <Text style={[styles.openLabel, lightArtwork && styles.openLabelOnLight]}>
          {t('viewer.open')}
        </Text>
        <View style={styles.roundButton}>
          <IconSymbol name="chevron.up" size={22} color={CHIP_TEXT} weight="semibold" />
        </View>
      </Pressable>

      {/* Navigation unten */}
      <View style={[styles.bottomBar, { bottom: insets.bottom + 22 }]}>
        <Pressable
          onPress={() => goTo(week - 1)}
          disabled={week <= FETUS_VIEWER_FIRST_WEEK}
          style={[styles.roundButton, week <= FETUS_VIEWER_FIRST_WEEK && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel={t('viewer.prev')}
        >
          <IconSymbol name="arrow.left" size={22} color={CHIP_TEXT} weight="semibold" />
        </Pressable>

        <View style={styles.weekChip}>
          <Pressable onPress={() => openSheet(false)} accessibilityRole="button" style={styles.weekChipLabel}>
            <Text style={styles.weekText}>{t('viewer.weekLabel', { week })}</Text>
          </Pressable>
          <Pressable
            onPress={() => openSheet(true)}
            style={styles.infoButton}
            accessibilityRole="button"
            accessibilityLabel={t('viewer.info')}
            hitSlop={6}
          >
            <Text style={styles.infoText}>i</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => goTo(week + 1)}
          disabled={week >= FETUS_VIEWER_LAST_WEEK}
          style={[styles.roundButton, week >= FETUS_VIEWER_LAST_WEEK && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel={t('viewer.next')}
        >
          <IconSymbol name="arrow.right" size={22} color={CHIP_TEXT} weight="semibold" />
        </Pressable>
      </View>

      </>)}

      {/* Detail-Sheet */}
      <Animated.View
        pointerEvents={sheetOpen ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: sheetAnim }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} />
      </Animated.View>
      <Animated.View
        pointerEvents={sheetOpen ? 'auto' : 'none'}
        style={[
          styles.sheet,
          {
            height: sheetHeight + insets.bottom,
            paddingBottom: insets.bottom + 12,
            transform: [{ translateY: sheetAnim.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight + insets.bottom + 40, 0] }) }],
          },
        ]}
      >
        <Pressable onPress={() => setSheetOpen(false)} style={styles.grabberArea} accessibilityRole="button" accessibilityLabel={t('viewer.close')}>
          <View style={styles.grabber} />
        </Pressable>
        <ScrollView contentContainerStyle={styles.sheetContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.sheetTitle}>{t('viewer.sheetTitle', { week })}</Text>
          {current.source.kind === 'carnegie' && (
            <Text style={styles.sheetSub}>{t('viewer.stage', { stage: current.source.stage })}</Text>
          )}
          {info && (
            <>
              <Text style={styles.sheetComparison}>{t('hero.comparison', { comparison: info.fruitComparison })}</Text>
              <View style={styles.metricRow}>
                <View style={styles.metric}>
                  <Text style={styles.metricLabel}>{t('metric.length')}</Text>
                  <Text style={styles.metricValue}>{info.length}</Text>
                </View>
                <View style={styles.metric}>
                  <Text style={styles.metricLabel}>{t('metric.weight')}</Text>
                  <Text style={styles.metricValue}>{info.weight}</Text>
                </View>
              </View>
              <Text style={styles.sectionTitle}>{t('development.title')}</Text>
              <Text style={styles.body}>{info.description}</Text>
            </>
          )}

          <Text style={styles.disclaimer}>{t('viewer.disclaimer')}</Text>

          <Pressable onPress={() => setShowSources((v) => !v)} accessibilityRole="button" style={styles.sourcesHeader}>
            <Text style={styles.sectionTitle}>{t('viewer.sources.title')}</Text>
            <IconSymbol name={showSources ? 'chevron.up' : 'chevron.down'} size={16} color={CHIP_TEXT} />
          </Pressable>
          {showSources && (
            <View>
              {current.source.kind === 'carnegie' && (
                <Text style={styles.link} onPress={() => void Linking.openURL((current.source as { url: string }).url)}>
                  {t('viewer.sources.model', { stage: current.source.stage, id: current.source.nihId })}
                </Text>
              )}
              <Text style={styles.small}>{t('viewer.sources.carnegie')}</Text>
              <Text style={styles.link} onPress={() => void Linking.openURL(CC_BY_LICENSE_URL)}>
                {t('viewer.sources.license')}
              </Text>
              <Text style={styles.small}>{t('viewer.sources.makehuman')}</Text>
              <Text style={styles.link} onPress={() => void Linking.openURL(MAKEHUMAN_LICENSE_URL)}>
                {t('viewer.sources.makehumanLicense')}
              </Text>
              <Text style={styles.link} onPress={() => void Linking.openURL(FETAL_HEAD_ATLAS_URL)}>
                {t('viewer.sources.headAtlas')}
              </Text>
              <Text style={styles.small}>{t('viewer.sources.early')}</Text>
            </View>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  lightArtworkBackground: { backgroundColor: ARTWORK_BG },
  center: { alignItems: 'center', justifyContent: 'center' },
  threeDButton: {
    position: 'absolute',
    left: 18,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: CHIP,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  threeDText: { color: CHIP_TEXT, fontSize: 15, fontWeight: '800' },
  hint3d: { position: 'absolute', left: 70, right: 70, alignItems: 'center' },
  hint3dText: { color: '#65463a', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  closeButton: {
    position: 'absolute',
    right: 18,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(60, 48, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  openRow: { position: 'absolute', right: 20, flexDirection: 'row', alignItems: 'center', gap: 14 },
  openLabel: { color: 'rgba(255,255,255,0.92)', fontSize: 16, fontWeight: '600' },
  openLabelOnLight: {
    color: CHIP_TEXT,
    backgroundColor: CHIP,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  bottomBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roundButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: CHIP,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  disabled: { opacity: 0.4 },
  weekChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CHIP,
    borderRadius: 26,
    paddingLeft: 18,
    paddingRight: 6,
    height: 52,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  weekChipLabel: { paddingRight: 10, height: '100%', justifyContent: 'center' },
  weekText: { color: CHIP_TEXT, fontSize: 17, fontWeight: '700' },
  infoButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: { color: CHIP_TEXT, fontSize: 19, fontWeight: '700', fontFamily: 'Menlo' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: SHEET_BG,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  grabberArea: { alignItems: 'center', paddingVertical: 10 },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(42,29,24,0.25)' },
  sheetContent: { paddingHorizontal: 24, paddingBottom: 24 },
  sheetTitle: { color: CHIP_TEXT, fontSize: 24, fontWeight: '800' },
  sheetSub: { color: 'rgba(42,29,24,0.6)', fontSize: 14, marginTop: 2 },
  sheetComparison: { color: CHIP_TEXT, fontSize: 17, marginTop: 10, fontWeight: '600' },
  metricRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  metric: { flex: 1, backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 16, padding: 12 },
  metricLabel: { color: 'rgba(42,29,24,0.6)', fontSize: 13 },
  metricValue: { color: CHIP_TEXT, fontSize: 18, fontWeight: '700', marginTop: 2 },
  sectionTitle: { color: CHIP_TEXT, fontSize: 16, fontWeight: '700', marginTop: 18, marginBottom: 6 },
  body: { color: 'rgba(42,29,24,0.85)', fontSize: 15, lineHeight: 22 },
  disclaimer: { color: 'rgba(42,29,24,0.55)', fontSize: 13, lineHeight: 18, marginTop: 16, fontStyle: 'italic' },
  sourcesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  small: { color: 'rgba(42,29,24,0.7)', fontSize: 13, lineHeight: 18, marginTop: 6 },
  link: { color: '#9a4a2e', fontSize: 13, lineHeight: 18, marginTop: 6, textDecorationLine: 'underline' },
});
