import { FormSheet, FormTextInput } from '@/components/ui/form-sheet';
import { TYPOGRAPHY } from '@/constants/Typography';
import {
  DOSE_UNITS,
  HEALTH_SYMPTOMS,
  MEASUREMENT_SITES,
  MEDICATION_KINDS,
  parseDoseInput,
  parseTemperatureInput,
  type DoseUnit,
  type HealthEntry,
  type HealthEntryType,
  type HealthSymptom,
  type MeasurementSite,
  type MedicationKind,
} from '@/lib/babyHealth';
import {
  createHealthEntry,
  deleteHealthEntry,
  HealthValidationFailure,
  updateHealthEntry,
} from '@/lib/babyHealthData';
import {
  doseUnitLabel,
  formatDateTime,
  medicationKindLabel,
  siteLabel,
  symptomLabel,
  validationMessage,
  type BabyHealthTranslator,
} from '@/lib/babyHealthTranslations';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/ThemedText';
import { Chip, ChipRow, DateTimeFieldButton, DateTimeOverlay, SectionLabel, type HealthPalette } from './healthUi';

const formatNumberInput = (value: number | null, localeTag: string) =>
  value === null ? '' : new Intl.NumberFormat(localeTag, { maximumFractionDigits: 2, useGrouping: false }).format(value);

export function HealthEntrySheet({
  visible,
  type,
  entry,
  babyId,
  t,
  localeTag,
  palette,
  readOnly,
  onClose,
  onChanged,
}: {
  visible: boolean;
  type: HealthEntryType;
  entry: HealthEntry | null;
  babyId: string | null;
  t: BabyHealthTranslator;
  localeTag: string;
  palette: HealthPalette;
  readOnly: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [measuredAt, setMeasuredAt] = useState(() => new Date());
  const [pickerVisible, setPickerVisible] = useState(false);
  const [temperature, setTemperature] = useState('');
  const [site, setSite] = useState<MeasurementSite | null>(null);
  const [kind, setKind] = useState<MedicationKind | null>(null);
  const [medicationName, setMedicationName] = useState('');
  const [dose, setDose] = useState('');
  const [doseUnit, setDoseUnit] = useState<DoseUnit>('mg');
  const [symptoms, setSymptoms] = useState<HealthSymptom[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const isDiaper = entry?.source === 'diaper';
  const locked = readOnly || isDiaper;

  useEffect(() => {
    if (!visible) return;
    setMeasuredAt(entry ? new Date(entry.measuredAt) : new Date());
    setTemperature(formatNumberInput(entry?.temperatureC ?? null, localeTag));
    setSite(entry?.measurementSite ?? null);
    setKind(entry?.medicationKind ?? null);
    setMedicationName(entry?.medicationName ?? '');
    setDose(formatNumberInput(entry?.doseAmount ?? null, localeTag));
    setDoseUnit(entry?.doseUnit ?? 'mg');
    setSymptoms(entry?.symptoms ?? []);
    setNotes(entry?.notes ?? '');
    setPickerVisible(false);
  }, [visible, entry, localeTag]);

  const title = entry
    ? t('entry.sheet.edit')
    : t(type === 'temperature' ? 'entry.sheet.temperature' : type === 'medication' ? 'entry.sheet.medication' : 'entry.sheet.symptom');

  const toggleSymptom = (symptom: HealthSymptom) =>
    setSymptoms((current) => (current.includes(symptom) ? current.filter((item) => item !== symptom) : [...current, symptom]));

  const handleSave = async () => {
    if (locked || !babyId) return;
    const trimmedDose = dose.trim();
    const parsedDose = trimmedDose ? parseDoseInput(trimmedDose) : null;
    if (type === 'medication' && trimmedDose && parsedDose === null) {
      Alert.alert(t('common.error'), validationMessage(t, 'invalidDose'));
      return;
    }
    const input = {
      type,
      measuredAt,
      temperatureC: type === 'temperature' ? parseTemperatureInput(temperature) : null,
      measurementSite: site,
      medicationKind: kind,
      medicationName,
      doseAmount: parsedDose,
      doseUnit: parsedDose === null ? null : doseUnit,
      symptoms,
      notes,
    };
    setBusy(true);
    const result = entry ? await updateHealthEntry(entry.id, input) : await createHealthEntry(babyId, input);
    setBusy(false);
    if (result.error) {
      if (result.error instanceof HealthValidationFailure) {
        Alert.alert(t('common.error'), validationMessage(t, result.error.code));
      } else {
        console.error('Health: save failed', result.error);
        Alert.alert(t('common.error'), t('alert.saveFailed'));
      }
      return;
    }
    onChanged();
    onClose();
  };

  const handleDelete = () => {
    if (!entry || locked) return;
    Alert.alert(t('entry.delete.title'), t('entry.delete.body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          const result = await deleteHealthEntry(entry.id);
          setBusy(false);
          if (result.error) {
            Alert.alert(t('common.error'), t('alert.deleteFailed'));
            return;
          }
          onChanged();
          onClose();
        },
      },
    ]);
  };

  return (
    <FormSheet
      visible={visible}
      isDark={palette.isDark}
      title={title}
      subtitle={isDiaper ? t('entry.readOnlyDiaper') : undefined}
      onClose={onClose}
      onCancel={onClose}
      busy={busy}
      confirmLabel={t('common.save')}
      confirmDisabled={locked || !babyId}
      onConfirm={locked ? undefined : handleSave}
      overlays={
        <DateTimeOverlay
          visible={pickerVisible}
          title={t('entry.field.time')}
          value={measuredAt}
          mode="datetime"
          maximumDate={new Date()}
          isDark={palette.isDark}
          onClose={() => setPickerVisible(false)}
          onConfirm={(date) => {
            setMeasuredAt(date);
            setPickerVisible(false);
          }}
        />
      }
    >
      <View style={styles.section}>
        <SectionLabel palette={palette}>{t('entry.field.time')}</SectionLabel>
        <DateTimeFieldButton
          isDark={palette.isDark}
          value={formatDateTime(measuredAt, localeTag)}
          onPress={() => !locked && setPickerVisible(true)}
        />
      </View>

      {type === 'temperature' && (
        <>
          <View style={styles.section}>
            <SectionLabel palette={palette}>{t('entry.field.temperature')}</SectionLabel>
            <FormTextInput
              isDark={palette.isDark}
              value={temperature}
              onChangeText={setTemperature}
              placeholder={t('entry.field.temperaturePlaceholder')}
              keyboardType="decimal-pad"
              editable={!locked}
              accessibilityLabel={t('entry.field.temperature')}
              maxLength={5}
            />
          </View>
          <View style={styles.section}>
            <SectionLabel palette={palette}>{t('entry.field.site')}</SectionLabel>
            <ChipRow>
              {MEASUREMENT_SITES.map((option) => (
                <Chip
                  key={option}
                  label={siteLabel(t, option)}
                  active={site === option}
                  palette={palette}
                  onPress={() => !locked && setSite((current) => (current === option ? null : option))}
                />
              ))}
            </ChipRow>
          </View>
        </>
      )}

      {type === 'medication' && (
        <>
          <View style={styles.section}>
            <SectionLabel palette={palette}>{t('entry.field.medication')}</SectionLabel>
            <ChipRow>
              {MEDICATION_KINDS.map((option) => (
                <Chip
                  key={option}
                  label={medicationKindLabel(t, option)}
                  active={kind === option}
                  palette={palette}
                  onPress={() => !locked && setKind(option)}
                />
              ))}
            </ChipRow>
          </View>
          <View style={styles.section}>
            <SectionLabel palette={palette}>{t('entry.field.medicationName')}</SectionLabel>
            <FormTextInput
              isDark={palette.isDark}
              value={medicationName}
              onChangeText={setMedicationName}
              placeholder={t('entry.field.medicationNamePlaceholder')}
              editable={!locked}
              maxLength={80}
              accessibilityLabel={t('entry.field.medicationName')}
            />
          </View>
          <View style={styles.section}>
            <SectionLabel palette={palette}>{t('entry.field.dose')}</SectionLabel>
            <FormTextInput
              isDark={palette.isDark}
              value={dose}
              onChangeText={setDose}
              placeholder={t('entry.field.dosePlaceholder')}
              keyboardType="decimal-pad"
              editable={!locked}
              maxLength={8}
              accessibilityLabel={t('entry.field.dose')}
            />
            <ChipRow style={styles.unitRow}>
              {DOSE_UNITS.map((option) => (
                <Chip
                  key={option}
                  label={doseUnitLabel(t, option)}
                  active={doseUnit === option}
                  palette={palette}
                  onPress={() => !locked && setDoseUnit(option)}
                />
              ))}
            </ChipRow>
          </View>
          <ThemedText style={[TYPOGRAPHY.caption, styles.hint, { color: palette.textSecondary }]}>{t('med.hint')}</ThemedText>
        </>
      )}

      {type === 'symptom' && (
        <View style={styles.section}>
          <SectionLabel palette={palette}>{t('entry.field.symptoms')}</SectionLabel>
          <ChipRow>
            {HEALTH_SYMPTOMS.map((option) => (
              <Chip
                key={option}
                label={symptomLabel(t, option)}
                active={symptoms.includes(option)}
                palette={palette}
                onPress={() => !locked && toggleSymptom(option)}
              />
            ))}
          </ChipRow>
        </View>
      )}

      {!isDiaper && (
        <View style={styles.section}>
          <SectionLabel palette={palette}>{t('entry.field.notes')}</SectionLabel>
          <FormTextInput
            isDark={palette.isDark}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('entry.field.notesPlaceholder')}
            multiline
            editable={!locked}
            maxLength={2000}
            accessibilityLabel={t('entry.field.notes')}
          />
        </View>
      )}

      {entry && !locked && (
        <Pressable accessibilityRole="button" onPress={handleDelete} style={styles.deleteButton}>
          <ThemedText style={[TYPOGRAPHY.button, { color: palette.danger }]}>{t('common.delete')}</ThemedText>
        </Pressable>
      )}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 16 },
  unitRow: { marginTop: 8 },
  hint: { marginBottom: 16 },
  deleteButton: { alignItems: 'center', paddingVertical: 12, minHeight: 44 },
});
