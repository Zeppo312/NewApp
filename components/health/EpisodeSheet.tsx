import { ThemedText } from '@/components/ThemedText';
import { FormSheet, FormTextInput } from '@/components/ui/form-sheet';
import { TYPOGRAPHY } from '@/constants/Typography';
import { EPISODE_CATEGORIES, type EpisodeCategory, type IllnessEpisode } from '@/lib/babyHealth';
import {
  createIllnessEpisode,
  deleteIllnessEpisode,
  isActiveEpisodeConflict,
  updateIllnessEpisode,
} from '@/lib/babyHealthData';
import { categoryLabel, formatDateTime, type BabyHealthTranslator } from '@/lib/babyHealthTranslations';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Chip, ChipRow, DateTimeFieldButton, DateTimeOverlay, SectionLabel, type HealthPalette } from './healthUi';

type PickerTarget = 'start' | 'end' | null;

export function EpisodeSheet({
  visible,
  episode,
  babyId,
  t,
  localeTag,
  palette,
  readOnly,
  onClose,
  onChanged,
}: {
  visible: boolean;
  episode: IllnessEpisode | null;
  babyId: string | null;
  t: BabyHealthTranslator;
  localeTag: string;
  palette: HealthPalette;
  readOnly: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EpisodeCategory>('fever');
  const [startedAt, setStartedAt] = useState(() => new Date());
  const [endedAt, setEndedAt] = useState<Date | null>(null);
  const [notes, setNotes] = useState('');
  const [picker, setPicker] = useState<PickerTarget>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTitle(episode?.title ?? categoryLabel(t, 'fever'));
    setCategory(episode?.category ?? 'fever');
    setStartedAt(episode ? new Date(episode.startedAt) : new Date());
    setEndedAt(episode?.endedAt ? new Date(episode.endedAt) : null);
    setNotes(episode?.notes ?? '');
    setPicker(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur beim Öffnen neu befüllen
  }, [visible, episode]);

  const selectCategory = (next: EpisodeCategory) => {
    // Titel mitführen, solange er noch dem Vorschlag entspricht.
    setTitle((current) => (!current.trim() || current === categoryLabel(t, category) ? categoryLabel(t, next) : current));
    setCategory(next);
  };

  const handleSave = async () => {
    if (readOnly || !babyId) return;
    if (!title.trim()) {
      Alert.alert(t('common.error'), t('validation.missingTitle'));
      return;
    }
    if (endedAt && endedAt.getTime() < startedAt.getTime()) {
      Alert.alert(t('common.error'), t('validation.endBeforeStart'));
      return;
    }
    setBusy(true);
    const input = { title, category, startedAt, endedAt, notes };
    const result = episode ? await updateIllnessEpisode(episode.id, input) : await createIllnessEpisode(babyId, input);
    setBusy(false);
    if (result.error) {
      if (isActiveEpisodeConflict(result.error)) {
        Alert.alert(t('common.error'), t('episode.alreadyActive'));
      } else {
        console.error('Health: episode save failed', result.error);
        Alert.alert(t('common.error'), t('alert.saveFailed'));
      }
      onChanged();
      return;
    }
    onChanged();
    onClose();
  };

  const handleDelete = () => {
    if (!episode || readOnly) return;
    Alert.alert(t('episode.delete.title'), t('episode.delete.body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          const result = await deleteIllnessEpisode(episode.id);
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
      title={episode ? t('episode.sheet.edit') : t('episode.sheet.new')}
      subtitle={t('episode.sheet.subtitle')}
      onClose={onClose}
      onCancel={onClose}
      busy={busy}
      confirmLabel={t('common.save')}
      confirmDisabled={readOnly || !babyId}
      onConfirm={readOnly ? undefined : handleSave}
      overlays={
        <DateTimeOverlay
          visible={picker !== null}
          title={picker === 'end' ? t('episode.field.end') : t('episode.field.start')}
          value={picker === 'end' ? endedAt ?? new Date() : startedAt}
          mode="datetime"
          minimumDate={picker === 'end' ? startedAt : undefined}
          maximumDate={new Date()}
          isDark={palette.isDark}
          onClose={() => setPicker(null)}
          onConfirm={(date) => {
            if (picker === 'end') setEndedAt(date);
            else setStartedAt(date);
            setPicker(null);
          }}
        />
      }
    >
      <View style={styles.section}>
        <SectionLabel palette={palette}>{t('episode.field.category')}</SectionLabel>
        <ChipRow>
          {EPISODE_CATEGORIES.map((option) => (
            <Chip
              key={option}
              label={categoryLabel(t, option)}
              active={category === option}
              palette={palette}
              onPress={() => !readOnly && selectCategory(option)}
            />
          ))}
        </ChipRow>
      </View>
      <View style={styles.section}>
        <SectionLabel palette={palette}>{t('episode.field.title')}</SectionLabel>
        <FormTextInput
          isDark={palette.isDark}
          value={title}
          onChangeText={setTitle}
          placeholder={t('episode.field.titlePlaceholder')}
          maxLength={80}
          editable={!readOnly}
          accessibilityLabel={t('episode.field.title')}
        />
      </View>
      <View style={styles.section}>
        <SectionLabel palette={palette}>{t('episode.field.start')}</SectionLabel>
        <DateTimeFieldButton
          isDark={palette.isDark}
          value={formatDateTime(startedAt, localeTag)}
          onPress={() => !readOnly && setPicker('start')}
        />
      </View>
      {episode?.endedAt && endedAt && (
        <View style={styles.section}>
          <SectionLabel palette={palette}>{t('episode.field.end')}</SectionLabel>
          <DateTimeFieldButton
            isDark={palette.isDark}
            value={formatDateTime(endedAt, localeTag)}
            onPress={() => !readOnly && setPicker('end')}
          />
        </View>
      )}
      <View style={styles.section}>
        <SectionLabel palette={palette}>{t('episode.field.notes')}</SectionLabel>
        <FormTextInput
          isDark={palette.isDark}
          value={notes}
          onChangeText={setNotes}
          placeholder={t('episode.field.notesPlaceholder')}
          multiline
          maxLength={2000}
          editable={!readOnly}
          accessibilityLabel={t('episode.field.notes')}
        />
      </View>
      {episode && !readOnly && (
        <Pressable accessibilityRole="button" onPress={handleDelete} style={styles.deleteButton}>
          <ThemedText style={[TYPOGRAPHY.button, { color: palette.danger }]}>{t('common.delete')}</ThemedText>
        </Pressable>
      )}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 16 },
  deleteButton: { alignItems: 'center', paddingVertical: 12, minHeight: 44 },
});
