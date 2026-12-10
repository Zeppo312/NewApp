import Header from '@/components/Header';
import { CheckupsSection } from '@/components/health/CheckupsSection';
import { EpisodeSheet } from '@/components/health/EpisodeSheet';
import { FeverChart } from '@/components/health/FeverChart';
import { HealthEntrySheet } from '@/components/health/HealthEntrySheet';
import {
  SectionTitle,
  Chip,
  ChipRow,
  HEALTH_COLORS,
  IconCircle,
  QuickValueTile,
  levelColor,
  ListRow,
  StatusPill,
  TintedGlass,
  useHealthPalette,
  type HealthPalette,
} from '@/components/health/healthUi';
import { ActionButton } from '@/components/ui/action-button';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { SelectionTabs } from '@/components/ui/period-tabs';
import { ThemedText } from '@/components/ThemedText';
import { HomeBackground } from '@/components/ui/home-glass';
import { CONTENT_LAYOUT, LAYOUT_PAD, LiquidGlassCard, PRIMARY, RADIUS } from '@/constants/DesignGuide';
import { TYPOGRAPHY } from '@/constants/Typography';
import { useActiveBaby } from '@/contexts/ActiveBabyContext';
import { useAuth } from '@/contexts/AuthContext';
import { useBabyStatus } from '@/contexts/BabyStatusContext';
import { useLocale } from '@/contexts/LocaleContext';
import {
  classifyTemperature,
  collectSymptoms,
  defaultRange,
  entriesInRange,
  episodeDurationDays,
  episodeRange,
  findActiveEpisode,
  getFeverStats,
  getHealthWarnings,
  sortEntriesDesc,
  summarizeMedications,
  temperatureReadings,
  type HealthEntry,
  type HealthEntryType,
  type IllnessEpisode,
} from '@/lib/babyHealth';
import { endIllnessEpisode, getHealthEntries, getIllnessEpisodes } from '@/lib/babyHealthData';
import { buildEpisodeDoctorDraft, buildHealthReportHtml, shareHealthReportPdf } from '@/lib/babyHealthReport';
import {
  createBabyHealthTranslator,
  formatDateShort,
  formatDateTime,
  formatDose,
  formatElapsed,
  formatTemperature,
  formatTime,
  levelLabel,
  medicationDisplayName,
  siteLabel,
  symptomLabel,
  type BabyHealthTranslator,
} from '@/lib/babyHealthTranslations';
import { suggestCheckupAppointment, type CheckupScheduleItem } from '@/lib/checkups';
import { useFeatureAccess } from '@/lib/entitlements';
import { getDoctorQuestions } from '@/lib/supabase';
import { createPlannerEventForUser } from '@/services/planner';
import { useFocusEffect } from '@/lib/navigation/useFocusEffect';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, View } from 'react-native';

type Tab = 'illness' | 'checkups';
type EntrySheetState = { type: HealthEntryType; entry: HealthEntry | null } | null;

export default function HealthScreen() {
  const params = useLocalSearchParams<{ tab?: string; add?: string }>();
  const router = useRouter();
  const { locale, localeTag } = useLocale();
  const t = useMemo(() => createBabyHealthTranslator(locale), [locale]);
  const palette = useHealthPalette();
  const { user } = useAuth();
  const { activeBabyId, activeBaby, isReady } = useActiveBaby();
  const { isReadOnlyPreviewMode } = useBabyStatus();
  const pdfAccess = useFeatureAccess('pdfExport');
  const plannerAccess = useFeatureAccess('planner');

  const [tab, setTab] = useState<Tab>(params.tab === 'checkups' ? 'checkups' : 'illness');
  const [episodes, setEpisodes] = useState<IllnessEpisode[]>([]);
  const [entries, setEntries] = useState<HealthEntry[]>([]);
  const [loading, setLoading] = useState(true);
  // Auswahl gilt nur für das Kind, für das sie getroffen wurde (Kindwechsel = aktuelle Ansicht).
  const [viewSelection, setViewSelection] = useState<{ babyId: string | null; episodeId: string | null; showAllPast: boolean }>(
    { babyId: null, episodeId: null, showAllPast: false },
  );
  const [episodeSheet, setEpisodeSheet] = useState<{ episode: IllnessEpisode | null } | null>(null);
  const [entrySheet, setEntrySheet] = useState<EntrySheetState>(null);
  const [exporting, setExporting] = useState(false);
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const loadSeq = useRef(0);

  const selectionApplies = viewSelection.babyId === activeBabyId;
  const viewEpisodeId = selectionApplies ? viewSelection.episodeId : null;
  const showAllPast = selectionApplies && viewSelection.showAllPast;
  const setViewEpisodeId = (episodeId: string | null) =>
    setViewSelection((current) => ({ babyId: activeBabyId, episodeId, showAllPast: current.babyId === activeBabyId && current.showAllPast }));
  const setShowAllPast = (value: boolean) =>
    setViewSelection((current) => ({ babyId: activeBabyId, episodeId: current.babyId === activeBabyId ? current.episodeId : null, showAllPast: value }));
  const activeEpisode = findActiveEpisode(episodes);
  const viewedEpisode = viewEpisodeId ? episodes.find((e) => e.id === viewEpisodeId) ?? null : activeEpisode;
  const range = useMemo(
    () => (viewedEpisode ? episodeRange(viewedEpisode, now) : defaultRange(now)),
    [viewedEpisode, now],
  );
  const visibleEntries = useMemo(() => sortEntriesDesc(entriesInRange(entries, range)), [entries, range]);
  const readings = useMemo(() => temperatureReadings(visibleEntries), [visibleEntries]);
  const stats = useMemo(() => getFeverStats(visibleEntries), [visibleEntries]);
  // Warnungen und Medikamente beziehen sich immer auf "jetzt", nicht auf eine alte Episode.
  const warnings = useMemo(() => getHealthWarnings(entries, activeBaby?.birth_date, now), [entries, activeBaby?.birth_date, now]);
  const medications = useMemo(() => summarizeMedications(visibleEntries, now), [visibleEntries, now]);
  const symptoms = useMemo(() => collectSymptoms(visibleEntries), [visibleEntries]);
  const pastEpisodes = episodes.filter((episode) => episode.endedAt !== null);

  const load = useCallback(async () => {
    if (!isReady) return;
    const seq = ++loadSeq.current;
    const current = new Date();
    setNow(current);
    if (!activeBabyId) {
      setEpisodes([]);
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const episodesResult = await getIllnessEpisodes(activeBabyId);
    if (seq !== loadSeq.current) return;
    if (episodesResult.error) {
      setLoading(false);
      console.error('Health: load episodes failed', episodesResult.error);
      Alert.alert(t('common.error'), t('alert.loadFailed'));
      return;
    }
    const loadedEpisodes = episodesResult.data;
    // Ein Abruf deckt die angezeigte Episode und die letzten 7 Tage (Warnungen) ab.
    const viewed = (viewEpisodeId && loadedEpisodes.find((e) => e.id === viewEpisodeId)) || findActiveEpisode(loadedEpisodes);
    const recent = defaultRange(current);
    const from = viewed ? new Date(Math.min(Date.parse(viewed.startedAt), recent.from.getTime())) : recent.from;
    const to = viewed?.endedAt ? new Date(Math.max(Date.parse(viewed.endedAt), current.getTime())) : current;
    const entriesResult = await getHealthEntries(activeBabyId, { from, to });
    if (seq !== loadSeq.current) return;
    setLoading(false);
    setEpisodes(loadedEpisodes);
    if (entriesResult.error) {
      console.error('Health: load entries failed', entriesResult.error);
      Alert.alert(t('common.error'), t('alert.loadFailed'));
      return;
    }
    setEntries(entriesResult.data);
  }, [activeBabyId, isReady, t, viewEpisodeId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // "Vor X Std." aktuell halten, solange der Screen offen ist.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const reload = useCallback(() => {
    setRefreshKey((key) => key + 1);
    void load();
  }, [load]);

  const ensureWritable = () => {
    if (isReadOnlyPreviewMode) {
      Alert.alert(t('screen.title'), t('screen.previewSubtitle'));
      return false;
    }
    if (!activeBabyId) {
      Alert.alert(t('screen.title'), t('noBaby'));
      return false;
    }
    return true;
  };

  const openEntry = (type: HealthEntryType, entry: HealthEntry | null = null) => {
    if (!entry && !ensureWritable()) return;
    setEntrySheet({ type, entry });
  };

  // Schnellaktion von der Startseite (/health?add=temperature|medication|symptom): Formular direkt öffnen.
  const consumedAdd = useRef<string | null>(null);
  useEffect(() => {
    const add = params.add;
    if (!add) {
      consumedAdd.current = null;
      return;
    }
    if (!isReady || !activeBabyId || isReadOnlyPreviewMode) return;
    if (add !== 'temperature' && add !== 'medication' && add !== 'symptom') return;
    if (consumedAdd.current === add) return;
    consumedAdd.current = add;
    setTab('illness');
    setEntrySheet({ type: add, entry: null });
    router.setParams({ add: undefined });
  }, [params.add, isReady, activeBabyId, isReadOnlyPreviewMode, router]);

  const confirmEndEpisode = (episode: IllnessEpisode) => {
    if (!ensureWritable()) return;
    Alert.alert(t('episode.endConfirm.title'), t('episode.endConfirm.body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('episode.end'),
        onPress: async () => {
          const result = await endIllnessEpisode(episode);
          if (result.error) Alert.alert(t('common.error'), t('alert.saveFailed'));
          reload();
        },
      },
    ]);
  };

  const askDoctor = (draft: string) => {
    router.push({ pathname: '/doctor-questions', params: { draft } });
  };

  const exportReport = async () => {
    if (pdfAccess.hasAccess === false) {
      Alert.alert(t('alert.pdfLockedTitle'), t('alert.pdfLocked'), [
        { text: t('common.later'), style: 'cancel' },
        { text: t('common.viewPlans'), onPress: () => router.push('/paywall?origin=lock_pdfExport' as any) },
      ]);
      return;
    }
    try {
      setExporting(true);
      const questions = await getDoctorQuestions();
      const openQuestions = (questions.data ?? [])
        .filter((question: any) => !question.is_answered && typeof question.question === 'string')
        .map((question: any) => question.question as string);
      const html = buildHealthReportHtml({
        babyName: activeBaby?.name ?? null,
        birthDate: activeBaby?.birth_date ?? null,
        episode: viewedEpisode,
        range,
        entries: visibleEntries,
        openQuestions,
      }, t, localeTag);
      const outcome = await shareHealthReportPdf(html, t);
      if (outcome === 'unavailable') Alert.alert(t('alert.shareUnavailableTitle'), t('alert.shareUnavailable'));
    } catch (error) {
      console.error('Health: export failed', error);
      Alert.alert(t('common.error'), t('alert.exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  const addCheckupToPlanner = async (item: CheckupScheduleItem) => {
    if (!ensureWritable() || !user?.id) return;
    if (plannerAccess.hasAccess === false) {
      Alert.alert(t('alert.plannerLockedTitle'), t('alert.plannerLocked'), [
        { text: t('common.later'), style: 'cancel' },
        { text: t('common.viewPlans'), onPress: () => router.push('/paywall?origin=lock_planner' as any) },
      ]);
      return;
    }
    const start = suggestCheckupAppointment(item, new Date());
    const end = new Date(start.getTime() + 60 * 60_000);
    const label = item.definition.label;
    try {
      await createPlannerEventForUser(user.id, {
        title: t('checkups.plannerTitle', { label, name: activeBaby?.name || t('screen.title') }),
        start: start.toISOString(),
        end: end.toISOString(),
        babyId: activeBabyId,
        notes: `${t('checkups.window', { from: formatDateShort(item.windowStart, localeTag), to: formatDateShort(item.windowEnd, localeTag) })}\n${t('checkups.vaccinationHint')}`,
      });
      Alert.alert(t('alert.plannerAddedTitle'), t('alert.plannerAdded', {
        label,
        date: formatDateShort(start, localeTag),
        time: formatTime(start, localeTag),
      }));
    } catch (error) {
      console.error('Health: planner event failed', error);
      Alert.alert(t('common.error'), t('alert.plannerFailed'));
    }
  };

  const headerSubtitle = isReadOnlyPreviewMode
    ? t('screen.previewSubtitle')
    : activeEpisode ? t('screen.subtitleActive') : undefined;

  const latestTemp = stats.latest?.temperatureC ?? null;
  const lastMed = medications[0] ?? null;
  const timeline = showAllTimeline ? visibleEntries : visibleEntries.slice(0, TIMELINE_PREVIEW);
  const timelineGroups = groupByDay(timeline, now, t, localeTag);
  const rangeCaption = viewedEpisode
    ? t('episode.endedRange', { from: formatDateShort(range.from, localeTag), to: viewedEpisode.endedAt ? formatDateShort(range.to, localeTag) : t('report.ongoing') })
    : t('episode.last7days');

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <HomeBackground style={styles.flex}>
        <SafeAreaView style={styles.flex}>
          <StatusBar barStyle={palette.isDark ? 'light-content' : 'dark-content'} />
          <Header title={t('screen.title')} subtitle={headerSubtitle} showBackButton showBabySwitcher />
          <SelectionTabs
            value={tab}
            onSelect={setTab}
            isDark={palette.isDark}
            options={[{ value: 'illness', label: t('tab.illness') }, { value: 'checkups', label: t('tab.checkups') }]}
          />

          <ScrollView style={styles.flex} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {warnings.map((warning) => (
              <TintedGlass key={warning} color={HEALTH_COLORS.temperature} strong style={styles.bannerCard}>
                <View accessibilityRole="alert" style={styles.banner}>
                  <IconSymbol name="exclamationmark.triangle.fill" size={22} color={palette.danger} />
                  <ThemedText style={[TYPOGRAPHY.bodyStrong, styles.flex, { color: palette.danger }]}>
                    {t(warning === 'infantFever' ? 'warning.infantFever' : 'warning.veryHighFever')}
                  </ThemedText>
                </View>
              </TintedGlass>
            ))}

            {!activeBabyId && isReady ? (
              <Card palette={palette}>
                <ThemedText style={[TYPOGRAPHY.body, { color: palette.textPrimary }]}>{t('noBaby')}</ThemedText>
              </Card>
            ) : tab === 'checkups' ? (
              <CheckupsSection
                babyId={activeBabyId}
                babyName={activeBaby?.name || ''}
                birthDate={activeBaby?.birth_date ?? null}
                t={t}
                localeTag={localeTag}
                palette={palette}
                readOnly={isReadOnlyPreviewMode}
                refreshKey={refreshKey}
                onAddToPlanner={addCheckupToPlanner}
                onAskDoctor={(item) => askDoctor(t('doctorDraft.checkup', { label: item.definition.label }))}
              />
            ) : (
              <>
                <StatusHero
                  t={t}
                  palette={palette}
                  localeTag={localeTag}
                  now={now}
                  activeEpisode={activeEpisode}
                  viewedEpisode={viewedEpisode}
                  isViewingPast={!!viewEpisodeId && viewedEpisode?.id !== activeEpisode?.id}
                  readOnly={isReadOnlyPreviewMode}
                  onStart={() => ensureWritable() && setEpisodeSheet({ episode: null })}
                  onEdit={(episode) => !isReadOnlyPreviewMode && setEpisodeSheet({ episode })}
                  onEnd={confirmEndEpisode}
                  onBackToCurrent={() => setViewEpisodeId(null)}
                />

                <View style={styles.kpiRow}>
                  <QuickValueTile icon="thermometer.medium" color={HEALTH_COLORS.temperature} label={t('tile.temperature')} palette={palette}
                    value={latestTemp !== null ? formatTemperature(latestTemp, localeTag) : t('hero.noValue')}
                    accessibilityHint={t('quick.temperature')} disabled={isReadOnlyPreviewMode} onPress={() => openEntry('temperature')} />
                  <QuickValueTile icon="pills.fill" color={HEALTH_COLORS.medication} label={t('tile.medication')} palette={palette}
                    value={lastMed ? formatElapsed(t, lastMed.minutesSinceLast) : t('hero.noValue')}
                    accessibilityHint={t('quick.medication')} disabled={isReadOnlyPreviewMode} onPress={() => openEntry('medication')} />
                  <QuickValueTile icon="bandage.fill" color={HEALTH_COLORS.symptom} label={t('tile.symptom')} palette={palette}
                    value={String(symptoms.length)}
                    accessibilityHint={t('quick.symptom')} disabled={isReadOnlyPreviewMode} onPress={() => openEntry('symptom')} />
                </View>

                <SectionTitle title={t('fever.title')} caption={rangeCaption} palette={palette} />
                <Card palette={palette}>
                  {loading && entries.length === 0 ? (
                    <ActivityIndicator color={PRIMARY} style={styles.spaced} />
                  ) : readings.length === 0 ? (
                    <EmptyLine icon="thermometer.medium" text={t('fever.empty')} palette={palette} />
                  ) : (
                    <>
                      <View style={styles.statsRow}>
                        <StatPill label={t('fever.max')} value={formatTemperature(stats.max!.temperatureC as number, localeTag)}
                          color={levelColor(classifyTemperature(stats.max!.temperatureC as number), palette)} palette={palette} />
                        <StatPill label={t('fever.count')} value={String(stats.count)} color={palette.textPrimary} palette={palette} />
                      </View>
                      <FeverChart readings={readings} palette={palette} localeTag={localeTag} accessibilityLabel={t('fever.title')} />
                      <ThemedText style={[TYPOGRAPHY.caption, styles.spacedSmall, { color: palette.textSecondary }]}>{t('fever.legend')}</ThemedText>
                    </>
                  )}
                </Card>

                <SectionTitle title={t('med.title')} palette={palette} />
                <Card palette={palette}>
                  {medications.length === 0 ? (
                    <EmptyLine icon="pills.fill" text={t('med.empty')} palette={palette} />
                  ) : medications.map((med, index) => (
                    <ListRow
                      key={med.key}
                      palette={palette}
                      icon="pills.fill"
                      iconColor={HEALTH_COLORS.medication}
                      isLast={index === medications.length - 1}
                      title={medicationDisplayName(t, { medicationKind: med.kind, medicationName: med.name, fromDiaper: med.fromDiaper })}
                      subtitle={[formatDose(t, med.lastDoseAmount, med.lastDoseUnit, localeTag), formatDateTime(med.lastGivenAt, localeTag), t('med.doses24h', { count: med.dosesLast24h })]
                        .filter(Boolean).join(' · ')}
                      footer={<StatusPill label={t('med.lastGiven', { elapsed: formatElapsed(t, med.minutesSinceLast) })} color={palette.accent} background={`${PRIMARY}1F`} />}
                    />
                  ))}
                  <InfoLine text={t('med.hint')} palette={palette} />
                </Card>

                {symptoms.length > 0 && (<>
                  <SectionTitle title={t('symptom.title')} palette={palette} />
                  <Card palette={palette}>
                    <ChipRow style={styles.spacedSmall}>
                      {symptoms.map((symptom) => (
                        <Chip key={symptom} label={symptomLabel(t, symptom)} active palette={palette} onPress={() => openEntry('symptom')} />
                      ))}
                    </ChipRow>
                  </Card>
                </>)}

                <SectionTitle title={t('timeline.title')} caption={rangeCaption} palette={palette} />
                <Card palette={palette}>
                  {visibleEntries.length === 0 ? (
                    <EmptyLine icon="list.bullet" text={t('timeline.empty')} palette={palette} />
                  ) : (
                    <>
                      {timelineGroups.map((group) => (
                        <View key={group.key}>
                          <ThemedText style={[TYPOGRAPHY.caption, styles.dayHeader, { color: palette.textSecondary }]}>{group.label}</ThemedText>
                          {group.items.map((entry, index) => (
                            <TimelineRow key={entry.id} entry={entry} t={t} palette={palette} localeTag={localeTag}
                              isLast={index === group.items.length - 1} onPress={() => openEntry(entry.type, entry)} />
                          ))}
                        </View>
                      ))}
                      {visibleEntries.length > TIMELINE_PREVIEW && (
                        <Pressable accessibilityRole="button" onPress={() => setShowAllTimeline((v) => !v)} style={styles.linkButton}>
                          <ThemedText style={[TYPOGRAPHY.label, { color: palette.accent }]}>
                            {showAllTimeline ? t('timeline.showLess') : t('timeline.showAll', { count: visibleEntries.length })}
                          </ThemedText>
                        </Pressable>
                      )}
                    </>
                  )}
                </Card>

                <View style={styles.actionRow}>
                  <ActionTile icon="doc.text.fill" color={HEALTH_COLORS.checkup} label={t('action.exportShort')} busy={exporting}
                    onPress={exportReport} palette={palette} />
                  <ActionTile icon="questionmark.circle.fill" color={HEALTH_COLORS.medication} label={t('action.askDoctorShort')}
                    onPress={() => askDoctor(buildEpisodeDoctorDraft(t, localeTag, viewedEpisode, visibleEntries))} palette={palette} />
                </View>

                {pastEpisodes.length > 0 && (<>
                  <SectionTitle title={t('episode.past')} palette={palette} />
                  <Card palette={palette}>
                    {(showAllPast ? pastEpisodes : pastEpisodes.slice(0, 3)).map((episode, index, list) => (
                      <ListRow
                        key={episode.id}
                        palette={palette}
                        icon="cross.case.fill"
                        iconColor={viewEpisodeId === episode.id ? palette.accent : HEALTH_COLORS.temperature}
                        isLast={index === list.length - 1}
                        title={episode.title}
                        subtitle={t('episode.endedRange', { from: formatDateShort(episode.startedAt, localeTag), to: formatDateShort(episode.endedAt as string, localeTag) })}
                        onPress={() => setViewEpisodeId(episode.id)}
                      />
                    ))}
                    {pastEpisodes.length > 3 && !showAllPast && (
                      <Pressable accessibilityRole="button" onPress={() => setShowAllPast(true)} style={styles.linkButton}>
                        <ThemedText style={[TYPOGRAPHY.label, { color: palette.accent }]}>{t('episode.showAll')}</ThemedText>
                      </Pressable>
                    )}
                  </Card>
                </>)}
              </>
            )}

            <View style={styles.disclaimer}>
              <IconSymbol name="info.circle.fill" size={18} color={palette.textSecondary} />
              <ThemedText style={[TYPOGRAPHY.caption, styles.flex, { color: palette.textSecondary }]}>
                <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary, fontWeight: '700' }]}>{`${t('disclaimer.title')}: `}</ThemedText>
                {t('disclaimer.body')}
              </ThemedText>
            </View>
          </ScrollView>
        </SafeAreaView>
      </HomeBackground>

      <EpisodeSheet
        visible={!!episodeSheet}
        episode={episodeSheet?.episode ?? null}
        babyId={activeBabyId}
        t={t}
        localeTag={localeTag}
        palette={palette}
        readOnly={isReadOnlyPreviewMode}
        onClose={() => setEpisodeSheet(null)}
        onChanged={reload}
      />
      <HealthEntrySheet
        visible={!!entrySheet}
        type={entrySheet?.type ?? 'temperature'}
        entry={entrySheet?.entry ?? null}
        babyId={activeBabyId}
        t={t}
        localeTag={localeTag}
        palette={palette}
        readOnly={isReadOnlyPreviewMode}
        onClose={() => setEntrySheet(null)}
        onChanged={reload}
      />
    </>
  );
}

const TIMELINE_PREVIEW = 5;

const ENTRY_VISUAL: Record<HealthEntryType, { icon: string; color: string }> = {
  temperature: { icon: 'thermometer.medium', color: HEALTH_COLORS.temperature },
  medication: { icon: 'pills.fill', color: HEALTH_COLORS.medication },
  symptom: { icon: 'bandage.fill', color: HEALTH_COLORS.symptom },
};


const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

function groupByDay(entries: HealthEntry[], now: Date, t: BabyHealthTranslator, localeTag: string) {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: { key: string; label: string; items: HealthEntry[] }[] = [];
  for (const entry of entries) {
    const date = new Date(entry.measuredAt);
    const key = dayKey(date);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label = key === today ? t('day.today') : key === yesterday ? t('day.yesterday')
        : new Intl.DateTimeFormat(localeTag, { weekday: 'long', day: '2-digit', month: '2-digit' }).format(date);
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(entry);
  }
  return groups;
}

function Card({ children, palette }: { children: React.ReactNode; palette: HealthPalette }) {
  return (
    <LiquidGlassCard style={styles.card} overlayColor={palette.glassOverlay}>
      <View style={styles.cardInner}>{children}</View>
    </LiquidGlassCard>
  );
}

function StatPill({ label, value, color, palette }: { label: string; value: string; color: string; palette: HealthPalette }) {
  return (
    <View style={[styles.statPill, { backgroundColor: palette.chipBackground, borderColor: palette.chipBorder }]}>
      <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]}>{label}</ThemedText>
      <ThemedText style={[TYPOGRAPHY.bodyStrong, { color, fontVariant: ['tabular-nums'] }]}>{value}</ThemedText>
    </View>
  );
}

function EmptyLine({ icon, text, palette }: { icon: string; text: string; palette: HealthPalette }) {
  return (
    <View style={styles.emptyLine}>
      <IconSymbol name={icon as any} size={18} color={palette.textSecondary} />
      <ThemedText style={[TYPOGRAPHY.bodySmall, styles.flex, { color: palette.textSecondary }]}>{text}</ThemedText>
    </View>
  );
}

function InfoLine({ text, palette }: { text: string; palette: HealthPalette }) {
  return (
    <View style={[styles.infoLine, { backgroundColor: palette.chipBackground }]}>
      <IconSymbol name="info.circle" size={16} color={palette.textSecondary} />
      <ThemedText style={[TYPOGRAPHY.caption, styles.flex, { color: palette.textSecondary }]}>{text}</ThemedText>
    </View>
  );
}

function ActionTile({ icon, color, label, onPress, busy, palette }: {
  icon: string; color: string; label: string; onPress: () => void; busy?: boolean; palette: HealthPalette;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={busy}
      style={({ pressed }) => [styles.quickTile, { opacity: pressed ? 0.7 : 1 }]}>
      <TintedGlass color={color} style={styles.quickCard}>
        <View style={styles.actionInner}>
          {busy ? <ActivityIndicator color={color} /> : <IconCircle name={icon} color={color} size={40} />}
          <ThemedText style={[TYPOGRAPHY.buttonSmall, styles.flex, { color: palette.textPrimary }]} numberOfLines={2}>{label}</ThemedText>
        </View>
      </TintedGlass>
    </Pressable>
  );
}

function StatusHero({
  t, palette, localeTag, now, activeEpisode, viewedEpisode, isViewingPast, readOnly,
  onStart, onEdit, onEnd, onBackToCurrent,
}: {
  t: BabyHealthTranslator;
  palette: HealthPalette;
  localeTag: string;
  now: Date;
  activeEpisode: IllnessEpisode | null;
  viewedEpisode: IllnessEpisode | null;
  isViewingPast: boolean;
  readOnly: boolean;
  onStart: () => void;
  onEdit: (episode: IllnessEpisode) => void;
  onEnd: (episode: IllnessEpisode) => void;
  onBackToCurrent: () => void;
}) {
  const episode = isViewingPast ? viewedEpisode : activeEpisode;

  if (!episode) {
    return (
      <TintedGlass color={HEALTH_COLORS.temperature} style={styles.card}>
        <View style={styles.cardInner}>
        <View style={styles.heroTop}>
          <IconCircle name="cross.case.fill" color={HEALTH_COLORS.temperature} size={52} />
          <View style={styles.flex}>
            <ThemedText style={[TYPOGRAPHY.headline, { color: palette.textPrimary }]}>{t('episode.none.title')}</ThemedText>
            <ThemedText style={[TYPOGRAPHY.bodySmall, { color: palette.textSecondary }]}>{t('episode.none.short')}</ThemedText>
          </View>
        </View>
        <ActionButton label={t('episode.start')} onPress={onStart} disabled={readOnly} isDark={palette.isDark} style={styles.spaced} />
        </View>
      </TintedGlass>
    );
  }

  return (
    <TintedGlass color={isViewingPast ? HEALTH_COLORS.checkup : PRIMARY} strong={!isViewingPast} style={styles.card}>
      <View style={styles.cardInner}>
        <View style={styles.heroTop}>
          <IconCircle name="cross.case.fill" color={isViewingPast ? palette.textSecondary : HEALTH_COLORS.temperature} size={48} />
          <View style={styles.flex}>
            <View style={styles.heroPills}>
              {isViewingPast
                ? <StatusPill label={t('episode.past')} color={palette.textSecondary} background={palette.chipBackground} />
                : <StatusPill label={`${t('screen.subtitleActive')} · ${t('hero.dayPill', { day: episodeDurationDays(episode, now) })}`}
                    color={palette.accent} background={`${PRIMARY}1F`} />}
            </View>
            <ThemedText style={[TYPOGRAPHY.headline, { color: palette.textPrimary }]} numberOfLines={2}>{episode.title}</ThemedText>
            <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]}>
              {t('episode.endedRange', {
                from: formatDateTime(episode.startedAt, localeTag),
                to: episode.endedAt ? formatDateTime(episode.endedAt, localeTag) : t('report.ongoing'),
              })}
            </ThemedText>
          </View>
          {!readOnly && (
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.edit')} onPress={() => onEdit(episode)} hitSlop={8}
              style={[styles.iconButton, { backgroundColor: palette.chipBackground }]}>
              <IconSymbol name="pencil" size={18} color={palette.textPrimary} />
            </Pressable>
          )}
        </View>
        {!!episode.notes && <ThemedText style={[TYPOGRAPHY.bodySmall, styles.spaced, { color: palette.textPrimary }]} numberOfLines={3}>{episode.notes}</ThemedText>}
        {isViewingPast ? (
          <ActionButton label={t('episode.backToCurrent')} variant="secondary" size="compact" onPress={onBackToCurrent} isDark={palette.isDark} style={styles.spaced} />
        ) : !readOnly && (
          <ActionButton label={t('episode.end')} variant="secondary" size="compact" onPress={() => onEnd(episode)} isDark={palette.isDark} style={styles.spaced} />
        )}
      </View>
    </TintedGlass>
  );
}

function TimelineRow({ entry, t, palette, localeTag, isLast, onPress }: {
  entry: HealthEntry; t: BabyHealthTranslator; palette: HealthPalette; localeTag: string; isLast: boolean; onPress: () => void;
}) {
  const visual = ENTRY_VISUAL[entry.type];
  let title = '';
  let detail: string | null = null;
  let right: React.ReactNode = null;
  if (entry.type === 'temperature' && entry.temperatureC !== null) {
    const level = classifyTemperature(entry.temperatureC);
    title = formatTemperature(entry.temperatureC, localeTag);
    detail = [entry.measurementSite ? siteLabel(t, entry.measurementSite) : null, entry.source === 'diaper' ? t('fever.fromDiaper') : null, entry.notes]
      .filter(Boolean).join(' · ') || null;
    right = <StatusPill label={levelLabel(t, level)} color={levelColor(level, palette)} background={`${levelColor(level, palette)}1F`} />;
  } else if (entry.type === 'medication') {
    title = medicationDisplayName(t, entry);
    detail = [formatDose(t, entry.doseAmount, entry.doseUnit, localeTag), entry.notes].filter(Boolean).join(' · ') || null;
  } else {
    title = entry.symptoms.map((symptom) => symptomLabel(t, symptom)).join(', ') || t('quick.symptom');
    detail = entry.notes;
  }
  return (
    <ListRow
      palette={palette}
      icon={visual.icon}
      iconColor={visual.color}
      title={title}
      subtitle={[formatTime(entry.measuredAt, localeTag), detail].filter(Boolean).join(' · ')}
      right={right}
      isLast={isLast}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  content: { paddingHorizontal: LAYOUT_PAD, paddingBottom: 48, paddingTop: 4 },
  bannerCard: { marginBottom: 12 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  kpiRow: { flexDirection: 'row', gap: CONTENT_LAYOUT.itemGap, marginBottom: 4 },
  card: { marginBottom: 12, borderRadius: RADIUS, overflow: 'hidden' },
  cardInner: { padding: CONTENT_LAYOUT.cardPadding, gap: 2 },
  spaced: { marginTop: 12 },
  spacedSmall: { marginTop: 6 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroPills: { flexDirection: 'row', marginBottom: 4 },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  quickTile: { flex: 1 },
  quickCard: { borderRadius: RADIUS, overflow: 'hidden', flex: 1 },
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  actionInner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, minHeight: 72 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  statPill: { flexDirection: 'row', alignItems: 'baseline', gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  emptyLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  infoLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 14, padding: 10, marginTop: 10 },
  dayHeader: { textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '700', marginTop: 10 },
  linkButton: { paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  disclaimer: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 6, paddingVertical: 8 },
});
