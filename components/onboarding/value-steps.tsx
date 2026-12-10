import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { OnboardingSurface } from './surfaces';
import { onboardingColors as brand } from './theme';
import { valueCopy } from './value-copy';
import { TrackerPreview } from './tracker-preview';
import { LottiMedallion } from './lotti-medallion';
import type { OnboardingLocale } from '@/lib/onboardingTranslations';

/** First screen: what Lotti does, with real (read-only) tracker cards as illustration. */
export function WelcomeStep({ locale }: { locale: OnboardingLocale }) {
  const c = valueCopy(locale);
  return <View style={s.screen}>
    <LottiMedallion pose="waving" size="hero" float style={s.hero} />
    <Text accessibilityRole="header" style={[s.title, s.welcomeTitle]}>{c.welcomeTitle}</Text>
    <Text style={[s.body, s.welcomeBody]}>{c.welcomeBody}</Text>
    <View style={s.visualArea}>
      <View style={s.preview}><TrackerPreview kind="daily" locale={locale} cardsOnly /></View>
    </View>
  </View>;
}

/** Explains the store's free week before the paywall, so subscribing reads as trying, not committing. */
export function TrialStep({ locale }: { locale: OnboardingLocale }) {
  const c = valueCopy(locale);
  const rows = [
    { icon: 'sparkles', label: c.trialToday, text: c.trialTodayText },
    { icon: 'heart.fill', label: c.trialWeek, text: c.trialWeekText },
    { icon: 'creditcard.fill', label: c.trialAfter, text: c.trialAfterText },
  ] as const;
  return <View style={s.screen}>
    <Text style={s.eyebrow}>{c.trialEyebrow}</Text>
    <Text accessibilityRole="header" style={s.title}>{c.trialTitle}</Text>
    <Text style={s.body}>{c.trialBody}</Text>
    <View style={s.trialArea}>
      <LottiMedallion pose="heart" size={92} float />
      <OnboardingSurface tone={brand.softAccent} style={s.trialCard}>
        {rows.map((row, i) => <View key={row.label} style={s.trialRow}>
          <View style={s.trialRail}>
            <View style={[s.trialIcon, i === 0 && s.trialIconActive]}><IconSymbol name={row.icon} size={20} color={i === 0 ? brand.white : brand.accentText} /></View>
            {i < rows.length - 1 && <View style={s.trialLine} />}
          </View>
          <View style={[s.trialCopy, i === rows.length - 1 && s.trialCopyLast]}><Text style={s.trialLabel}>{row.label}</Text><Text style={s.trialText}>{row.text}</Text></View>
        </View>)}
      </OnboardingSurface>
      <View style={s.trialChips}>
        {[c.trialNoPayment, c.trialCancel].map(chip => <View key={chip} style={s.trialChip}><IconSymbol name="checkmark.circle.fill" size={16} color={brand.accentText} /><Text style={s.trialChipText}>{chip}</Text></View>)}
      </View>
      <Text style={s.centered}>{c.trialNote}</Text>
    </View>
  </View>;
}

export const valueStyles = StyleSheet.create({
  screen: { flexGrow: 1, flexShrink: 0, gap: 16, paddingTop: 14, paddingBottom: 12 },
  title: { fontSize: 32, lineHeight: 39, letterSpacing: -0.5, fontWeight: '700', color: brand.text },
  body: { fontSize: 17, lineHeight: 25, color: brand.secondary },
});
const s = StyleSheet.create({
  ...valueStyles,
  visualArea: { flexGrow: 1, flexShrink: 0, justifyContent: 'center', gap: 20, paddingVertical: 16 },
  preview: { gap: 12 },
  centered: { fontSize: 13, lineHeight: 20, color: brand.secondary, textAlign: 'center' },
  eyebrow: { fontSize: 11, letterSpacing: 1.5, color: brand.accentText, fontWeight: '700', marginBottom: -8 },
  trialArea: { flexGrow: 1, flexShrink: 0, justifyContent: 'center', gap: 16, paddingTop: 4 }, trialCard: { paddingVertical: 18, paddingHorizontal: 18 }, trialRow: { flexDirection: 'row', gap: 14 }, trialRail: { alignItems: 'center' },
  trialIcon: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.72)', backgroundColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center' }, trialIconActive: { backgroundColor: brand.accent, borderColor: brand.accent },
  trialLine: { flex: 1, width: 2, minHeight: 14, marginVertical: 4, borderRadius: 1, backgroundColor: 'rgba(142,78,198,0.28)' },
  trialCopy: { flex: 1, gap: 2, paddingTop: 1, paddingBottom: 14 }, trialCopyLast: { paddingBottom: 0 }, trialLabel: { color: brand.accentText, fontSize: 13, lineHeight: 18, fontWeight: '700' }, trialText: { color: brand.text, fontSize: 15, lineHeight: 21 },
  trialChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }, trialChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.82)' }, trialChipText: { color: brand.accentText, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  hero: { marginTop: 4, marginBottom: 10 }, welcomeTitle: { fontSize: 30, lineHeight: 37, textAlign: 'center' }, welcomeBody: { textAlign: 'center' },
});
