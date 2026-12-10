import { ThemedText } from '@/components/ThemedText';
import { ActionButton } from '@/components/ui/action-button';
import { FormSheet, FormTextInput } from '@/components/ui/form-sheet';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { CONTENT_LAYOUT, LiquidGlassCard, PRIMARY, RADIUS } from '@/constants/DesignGuide';
import { TYPOGRAPHY } from '@/constants/Typography';
import { getCheckups, saveCheckup } from '@/lib/babyHealthData';
import { checkupStatusLabel, formatDateShort, type BabyHealthTranslator } from '@/lib/babyHealthTranslations';
import {
  computeCheckupSchedule,
  getNextCheckup,
  parseDateOnly,
  toDateOnly,
  type CheckupRecord,
  type CheckupScheduleItem,
  type CheckupStatus,
} from '@/lib/checkups';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import {
  SectionTitle,
  DateTimeFieldButton,
  DateTimeOverlay,
  HEALTH_COLORS,
  IconCircle,
  ListRow,
  SectionLabel,
  StatusPill,
  TintedGlass,
  type HealthPalette,
} from './healthUi';

const statusVisual = (status: CheckupStatus, palette: HealthPalette) => {
  switch (status) {
    case 'done': return { icon: 'checkmark.circle.fill', color: palette.isDark ? '#7FD69F' : HEALTH_COLORS.success };
    case 'due': return { icon: 'calendar.badge.exclamationmark', color: palette.accent };
    case 'overdue': return { icon: 'exclamationmark.triangle.fill', color: palette.danger };
    case 'missed': return { icon: 'xmark.circle', color: palette.textSecondary };
    default: return { icon: 'clock', color: HEALTH_COLORS.checkup };
  }
};

export function CheckupsSection({
  babyId,
  birthDate,
  t,
  localeTag,
  palette,
  readOnly,
  refreshKey,
  onAskDoctor,
  onAddToPlanner,
}: {
  babyId: string | null;
  /** Für spätere Texte reserviert; aktuell nicht angezeigt. */
  babyName?: string;
  birthDate: string | null;
  t: BabyHealthTranslator;
  localeTag: string;
  palette: HealthPalette;
  readOnly: boolean;
  refreshKey: number;
  onAskDoctor: (item: CheckupScheduleItem) => void;
  onAddToPlanner: (item: CheckupScheduleItem) => void;
}) {
  const [records, setRecords] = useState<CheckupRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [showJ1, setShowJ1] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);
  const [editing, setEditing] = useState<CheckupScheduleItem | null>(null);

  const load = useCallback(async () => {
    if (!babyId) {
      setRecords([]);
      return;
    }
    setLoading(true);
    const result = await getCheckups(babyId);
    setLoading(false);
    if (result.error) {
      console.error('Health: checkups load failed', result.error);
      Alert.alert(t('common.error'), t('alert.loadFailed'));
      return;
    }
    setRecords(result.data);
  }, [babyId, t]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const schedule = useMemo(
    () => computeCheckupSchedule(birthDate, records, new Date(), { includeOptional: showJ1 || records.some((r) => r.key === 'j1') }),
    [birthDate, records, showJ1],
  );
  const next = getNextCheckup(schedule);
  const core = schedule.filter((item) => !item.definition.optional);
  const doneCount = core.filter((item) => item.status === 'done').length;
  // Verpasste Us ohne Haken (Toleranz abgelaufen) eingeklappt, damit die Liste übersichtlich bleibt.
  const earlier = schedule.filter((item) => item.status === 'missed');
  const visible = schedule.filter((item) => item.status !== 'missed' || showEarlier);

  if (!birthDate) {
    return (
      <TintedGlass color={HEALTH_COLORS.checkup} style={styles.card}>
        <View style={styles.inner}>
          <View style={styles.heroTop}>
            <IconCircle name="calendar" color={HEALTH_COLORS.checkup} size={48} />
            <View style={styles.flex}>
              <ThemedText style={[TYPOGRAPHY.headline, { color: palette.textPrimary }]}>{t('checkups.title')}</ThemedText>
              <ThemedText style={[TYPOGRAPHY.bodySmall, { color: palette.textSecondary }]}>{t('checkups.noBirthDate')}</ThemedText>
            </View>
          </View>
        </View>
      </TintedGlass>
    );
  }

  return (
    <>
      <TintedGlass color={next ? statusVisual(next.status, palette).color : HEALTH_COLORS.success} strong style={styles.card}>
        <View style={styles.inner}>
          {next ? (
            <>
              <View style={styles.heroTop}>
                <View style={[styles.bigBadge, { backgroundColor: `${statusVisual(next.status, palette).color}22` }]}>
                  <ThemedText style={[TYPOGRAPHY.sectionTitle, { color: statusVisual(next.status, palette).color }]}>{next.definition.label}</ThemedText>
                </View>
                <View style={styles.flex}>
                  <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]}>{t('checkups.next')}</ThemedText>
                  <StatusPill label={checkupStatusLabel(t, next.status)} color={statusVisual(next.status, palette).color}
                    background={`${statusVisual(next.status, palette).color}1F`} />
                  <ThemedText style={[TYPOGRAPHY.bodySmall, styles.spacedTiny, { color: palette.textPrimary }]}>
                    {t('checkups.window', { from: formatDateShort(next.windowStart, localeTag), to: formatDateShort(next.windowEnd, localeTag) })}
                  </ThemedText>
                  {next.status === 'overdue' && (
                    <ThemedText style={[TYPOGRAPHY.caption, { color: palette.danger }]}>
                      {t('checkups.tolerance', { date: formatDateShort(next.toleranceEnd, localeTag) })}
                    </ThemedText>
                  )}
                </View>
              </View>
              {!readOnly && (
                <View style={styles.buttonRow}>
                  <ActionButton label={t('checkups.schedule')} size="compact" isDark={palette.isDark} style={styles.flex} onPress={() => onAddToPlanner(next)} />
                  <ActionButton label={t('checkups.markDone')} size="compact" variant="secondary" isDark={palette.isDark} style={styles.flex} onPress={() => setEditing(next)} />
                </View>
              )}
            </>
          ) : (
            <View style={styles.heroTop}>
              <IconCircle name="checkmark.seal.fill" color={HEALTH_COLORS.success} size={48} />
              <ThemedText style={[TYPOGRAPHY.headline, styles.flex, { color: palette.textPrimary }]}>{t('checkups.allDone')}</ThemedText>
            </View>
          )}
          <View style={styles.progressHeader}>
            <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]}>{t('checkups.subtitle')}</ThemedText>
            <ThemedText style={[TYPOGRAPHY.label, { color: palette.textPrimary }]}>{t('checkups.progress', { done: doneCount, total: core.length })}</ThemedText>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: palette.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.7)' }]}>
            <View style={[styles.progressFill, { width: `${core.length ? (doneCount / core.length) * 100 : 0}%`, backgroundColor: HEALTH_COLORS.success }]} />
          </View>
        </View>
      </TintedGlass>

      <SectionTitle title={t('checkups.all')} palette={palette} right={loading ? <ActivityIndicator color={PRIMARY} /> : null} />
      <LiquidGlassCard style={styles.card} overlayColor={palette.glassOverlay}>
        <View style={styles.inner}>
          {earlier.length > 0 && (
            <Pressable accessibilityRole="button" onPress={() => setShowEarlier((v) => !v)} style={styles.toggleRow}>
              <IconSymbol name={showEarlier ? 'chevron.up' : 'chevron.down'} size={14} color={palette.accent} />
              <ThemedText style={[TYPOGRAPHY.label, { color: palette.accent }]}>
                {showEarlier ? t('checkups.hideEarlier') : t('checkups.earlier', { count: earlier.length })}
              </ThemedText>
            </Pressable>
          )}
          {visible.map((item, index) => {
            const visual = statusVisual(item.status, palette);
            return (
              <ListRow
                key={item.definition.key}
                palette={palette}
                icon={visual.icon}
                iconColor={visual.color}
                isLast={index === visible.length - 1}
                title={item.definition.label}
                subtitle={item.record?.completedOn
                  ? t('checkups.doneOn', { date: formatDateShort(item.record.completedOn, localeTag) })
                  : `${formatDateShort(item.windowStart, localeTag)} – ${formatDateShort(item.windowEnd, localeTag)}`}
                right={item.status === 'due' || item.status === 'overdue'
                  ? <StatusPill label={checkupStatusLabel(t, item.status)} color={visual.color} background={`${visual.color}1F`} />
                  : null}
                accessibilityLabel={`${item.definition.label}, ${checkupStatusLabel(t, item.status)}`}
                onPress={readOnly ? undefined : () => setEditing(item)}
              />
            );
          })}
        </View>
      </LiquidGlassCard>

      <View style={styles.j1Row}>
        <ThemedText style={[TYPOGRAPHY.bodySmall, styles.flex, { color: palette.textPrimary }]}>{t('checkups.showJ1')}</ThemedText>
        <Switch value={showJ1} onValueChange={setShowJ1} accessibilityLabel={t('checkups.showJ1')} trackColor={{ true: PRIMARY }} />
      </View>
      <View style={styles.footnote}>
        <IconSymbol name="info.circle" size={16} color={palette.textSecondary} />
        <ThemedText style={[TYPOGRAPHY.caption, styles.flex, { color: palette.textSecondary }]}>
          {`${t('checkups.vaccinationHint')} ${t('checkups.source')}`}
        </ThemedText>
      </View>

      <CheckupSheet
        item={editing}
        babyId={babyId}
        t={t}
        localeTag={localeTag}
        palette={palette}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); void load(); }}
        onAddToPlanner={(item) => { setEditing(null); onAddToPlanner(item); }}
        onAskDoctor={(item) => { setEditing(null); onAskDoctor(item); }}
      />
    </>
  );
}

function CheckupSheet({
  item,
  babyId,
  t,
  localeTag,
  palette,
  onClose,
  onSaved,
  onAddToPlanner,
  onAskDoctor,
}: {
  item: CheckupScheduleItem | null;
  babyId: string | null;
  t: BabyHealthTranslator;
  localeTag: string;
  palette: HealthPalette;
  onClose: () => void;
  onSaved: () => void;
  onAddToPlanner: (item: CheckupScheduleItem) => void;
  onAskDoctor: (item: CheckupScheduleItem) => void;
}) {
  const [completed, setCompleted] = useState(false);
  const [date, setDate] = useState(() => new Date());
  const [notes, setNotes] = useState('');
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item) return;
    // Beim Öffnen ist "abhaken mit heutigem Datum" der naheliegende Vorschlag.
    setCompleted(true);
    setDate(parseDateOnly(item.record?.completedOn) ?? new Date());
    setNotes(item.record?.notes ?? '');
    setPicker(false);
  }, [item]);

  const handleSave = async () => {
    if (!item || !babyId) return;
    setBusy(true);
    const result = await saveCheckup(babyId, item.definition.key, { completedOn: completed ? toDateOnly(date) : null, notes });
    setBusy(false);
    if (result.error) {
      console.error('Health: checkup save failed', result.error);
      Alert.alert(t('common.error'), t('alert.saveFailed'));
      return;
    }
    onSaved();
  };

  const label = item?.definition.label ?? '';
  const open = !!item && item.status !== 'done';
  return (
    <FormSheet
      visible={!!item}
      isDark={palette.isDark}
      title={t('checkups.sheet.title', { label })}
      subtitle={item ? t('checkups.window', { from: formatDateShort(item.windowStart, localeTag), to: formatDateShort(item.windowEnd, localeTag) }) : undefined}
      onClose={onClose}
      onCancel={onClose}
      busy={busy}
      confirmLabel={t('common.save')}
      onConfirm={handleSave}
      overlays={
        <DateTimeOverlay
          visible={picker}
          title={t('checkups.field.date')}
          value={date}
          mode="date"
          maximumDate={new Date()}
          isDark={palette.isDark}
          onClose={() => setPicker(false)}
          onConfirm={(next) => { setDate(next); setPicker(false); }}
        />
      }
    >
      {item && (
        <View style={styles.sheetActions}>
          {open && (
            <ActionButton label={t('checkups.toPlanner')} size="compact" variant="secondary" isDark={palette.isDark} style={styles.flex}
              onPress={() => onAddToPlanner(item)} />
          )}
          <ActionButton label={t('checkups.askDoctor')} size="compact" variant="secondary" isDark={palette.isDark} style={styles.flex}
            onPress={() => onAskDoctor(item)} />
        </View>
      )}
      <View style={styles.sheetRow}>
        <ThemedText style={[TYPOGRAPHY.bodyStrong, styles.flex, { color: palette.textPrimary }]}>{t('checkups.field.completed')}</ThemedText>
        <Switch value={completed} onValueChange={setCompleted} accessibilityLabel={t('checkups.field.completed')} trackColor={{ true: PRIMARY }} />
      </View>
      {completed && (
        <View style={styles.sheetSection}>
          <SectionLabel palette={palette}>{t('checkups.field.date')}</SectionLabel>
          <DateTimeFieldButton isDark={palette.isDark} value={formatDateShort(date, localeTag)} onPress={() => setPicker(true)} />
        </View>
      )}
      <View style={styles.sheetSection}>
        <SectionLabel palette={palette}>{t('checkups.field.notes')}</SectionLabel>
        <FormTextInput
          isDark={palette.isDark}
          value={notes}
          onChangeText={setNotes}
          placeholder={t('checkups.field.notesPlaceholder')}
          multiline
          maxLength={2000}
          accessibilityLabel={t('checkups.field.notes')}
        />
      </View>
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12, borderRadius: RADIUS, overflow: 'hidden' },
  inner: { padding: CONTENT_LAYOUT.cardPadding, gap: 2 },
  flex: { flex: 1 },
  spacedTiny: { marginTop: 4 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  bigBadge: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 16, flexWrap: 'wrap' },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 6 },
  progressFill: { height: 8, borderRadius: 4 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, minHeight: 44 },
  j1Row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, marginVertical: 4, minHeight: 44 },
  footnote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 6, marginBottom: 8 },
  sheetActions: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16, minHeight: 44 },
  sheetSection: { marginBottom: 16 },
});
