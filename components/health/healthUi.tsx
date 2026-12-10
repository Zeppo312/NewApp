import IOSBottomDatePicker from '@/components/modals/IOSBottomDatePicker';
import { ThemedText } from '@/components/ThemedText';
import DateTimePicker from '@/components/ui/DateTimePicker';
import { FormField } from '@/components/ui/form-sheet';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { Colors } from '@/constants/Colors';
import { CONTENT_LAYOUT, GLASS_OVERLAY, GLASS_OVERLAY_DARK, LiquidGlassCard, METRIC_TEXT, PRIMARY, SECTION_GAP_BOTTOM, SECTION_GAP_TOP } from '@/constants/DesignGuide';
import { TYPOGRAPHY } from '@/constants/Typography';
import { useAdaptiveColors } from '@/hooks/useAdaptiveColors';
import type { TemperatureLevel } from '@/lib/babyHealth';
import React from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export type HealthPalette = ReturnType<typeof useHealthPalette>;

export function useHealthPalette() {
  const adaptive = useAdaptiveColors();
  const isDark = adaptive.effectiveScheme === 'dark' || adaptive.isDarkBackground;
  return {
    isDark,
    textPrimary: isDark ? Colors.dark.textPrimary : '#5C4033',
    textSecondary: isDark ? Colors.dark.textSecondary : '#7D5A50',
    glassOverlay: isDark ? GLASS_OVERLAY_DARK : GLASS_OVERLAY,
    chipBackground: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.78)',
    chipBorder: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.07)',
    divider: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(125,90,80,0.12)',
    accent: isDark ? '#E9D5FF' : PRIMARY,
    danger: isDark ? '#FF9B94' : '#B3261E',
    dangerSurface: isDark ? 'rgba(179,38,30,0.28)' : 'rgba(179,38,30,0.10)',
    warnSurface: isDark ? 'rgba(255,183,77,0.20)' : 'rgba(255,183,77,0.20)',
    successText: isDark ? '#A5D6A7' : '#2E7D32',
  };
}

export const levelColor = (level: TemperatureLevel, palette: HealthPalette) => {
  switch (level) {
    case 'high': return palette.danger;
    case 'fever': return palette.isDark ? '#FFB27A' : '#E0702E';
    case 'elevated': return palette.isDark ? '#FFD580' : '#E3A21A';
    default: return palette.successText;
  }
};

export function Chip({
  label,
  active,
  onPress,
  palette,
  accessibilityHint,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  palette: HealthPalette;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? `${PRIMARY}22` : palette.chipBackground,
          borderColor: active ? palette.accent : palette.chipBorder,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <ThemedText style={[TYPOGRAPHY.buttonSmall, { color: active ? palette.accent : palette.textPrimary }]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function ChipRow({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.chipRow, style]}>{children}</View>;
}

export function SectionLabel({ children, palette }: { children: React.ReactNode; palette: HealthPalette }) {
  return <ThemedText style={[TYPOGRAPHY.label, styles.sectionLabel, { color: palette.textPrimary }]}>{children}</ThemedText>;
}

/**
 * Datum/Uhrzeit-Feld für FormSheets. Das iOS-Overlay muss über `overlays`
 * des FormSheets gerendert werden (siehe DateTimeOverlay).
 */
export function DateTimeFieldButton({
  value,
  label,
  isDark,
  onPress,
}: {
  value: string;
  label?: string;
  isDark: boolean;
  onPress: () => void;
}) {
  return <FormField isDark={isDark} label={label} value={value} onPress={onPress} />;
}

export function DateTimeOverlay({
  visible,
  title,
  value,
  mode,
  minimumDate,
  maximumDate,
  isDark,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  value: Date;
  mode: 'date' | 'datetime';
  minimumDate?: Date;
  maximumDate?: Date;
  isDark: boolean;
  onClose: () => void;
  onConfirm: (date: Date) => void;
}) {
  if (Platform.OS === 'ios') {
    return (
      <IOSBottomDatePicker
        visible={visible}
        title={title}
        value={value}
        mode={mode}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        onClose={onClose}
        onConfirm={onConfirm}
        initialVariant={mode === 'date' ? 'calendar' : undefined}
      />
    );
  }
  if (!visible) return null;
  return (
    <DateTimePicker
      value={value}
      mode={mode}
      display="default"
      minimumDate={minimumDate}
      maximumDate={maximumDate}
      themeVariant={isDark ? 'dark' : 'light'}
      accentColor={PRIMARY}
      onChange={(event, date) => {
        if (event?.type === 'set' && date) onConfirm(date);
        else onClose();
      }}
    />
  );
}

/** Farbiger Icon-Kreis wie auf den Home-Kacheln. */
export function IconCircle({ name, color, size = 40 }: { name: string; color: string; size?: number }) {
  return (
    <View style={[styles.iconCircle, { width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}26` }]}>
      <IconSymbol name={name as any} size={Math.round(size * 0.5)} color={color} />
    </View>
  );
}

export function StatusPill({ label, color, background }: { label: string; color: string; background: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      <ThemedText style={[TYPOGRAPHY.caption, styles.pillText, { color }]} numberOfLines={1}>{label}</ThemedText>
    </View>
  );
}

/** Tippbare Listenzeile: Icon links, zwei Textzeilen, rechts Wert/Pill und Chevron. */
export function ListRow({
  icon,
  iconColor,
  title,
  subtitle,
  right,
  footer,
  onPress,
  palette,
  isLast,
  accessibilityLabel,
}: {
  icon?: string;
  iconColor?: string;
  title: string;
  subtitle?: string | null;
  right?: React.ReactNode;
  /** Unter dem Untertitel, z. B. ein Badge, das sonst den Titel umbrechen würde. */
  footer?: React.ReactNode;
  onPress?: () => void;
  palette: HealthPalette;
  isLast?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.divider },
        pressed && { opacity: 0.7 },
      ]}
    >
      {icon && <IconCircle name={icon} color={iconColor ?? palette.accent} size={36} />}
      <View style={styles.rowText}>
        <ThemedText style={[TYPOGRAPHY.bodyStrong, { color: palette.textPrimary }]} numberOfLines={2}>{title}</ThemedText>
        {!!subtitle && <ThemedText style={[TYPOGRAPHY.bodySmall, { color: palette.textSecondary }]} numberOfLines={2}>{subtitle}</ThemedText>}
        {footer ? <View style={styles.rowFooter}>{footer}</View> : null}
      </View>
      {right}
      {onPress && <IconSymbol name="chevron.right" size={16} color={palette.textSecondary} />}
    </Pressable>
  );
}

/** Abschnittsüberschrift außerhalb der Karten wie in "Unser Tag" und auf der Startseite. */
export function SectionTitle({ title, caption, palette, right }: { title: string; caption?: string | null; palette: HealthPalette; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionTitleRow}>
      <ThemedText accessibilityRole="header" style={[TYPOGRAPHY.sectionTitle, styles.sectionTitleText, { color: palette.textSecondary }]}>{title}</ThemedText>
      {!!caption && <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]} numberOfLines={1}>{caption}</ThemedText>}
      {right}
    </View>
  );
}

export function CardHeader({ title, caption, palette, right }: { title: string; caption?: string | null; palette: HealthPalette; right?: React.ReactNode }) {
  return (
    <View style={styles.cardHeader}>
      <View style={styles.rowText}>
        <ThemedText accessibilityRole="header" style={[TYPOGRAPHY.headline, { color: palette.textPrimary }]}>{title}</ThemedText>
        {!!caption && <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]}>{caption}</ThemedText>}
      </View>
      {right}
    </View>
  );
}

/** #rrggbb -> rgba(r, g, b, alpha) */
export const tint = (hex: string, alpha: number) => {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return hex;
  return `rgba(${parseInt(match[1], 16)}, ${parseInt(match[2], 16)}, ${parseInt(match[3], 16)}, ${alpha})`;
};

/**
 * Getöntes Glas wie die KPI-Kacheln im Schlaftracker
 * (Overlay 10 %, Rand 25 %, Blur 20).
 */
export function TintedGlass({
  color,
  children,
  style,
  onPress,
  strong,
}: {
  color: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  /** Etwas kräftiger für hervorgehobene Karten. */
  strong?: boolean;
}) {
  return (
    <LiquidGlassCard
      style={[styles.tinted, style]}
      intensity={20}
      overlayColor={tint(color, strong ? 0.14 : 0.1)}
      borderColor={tint(color, strong ? 0.4 : 0.25)}
      onPress={onPress}
    >
      {children}
    </LiquidGlassCard>
  );
}

/** KPI-Kachel: kleines Icon + Label, darunter großer Wert (wie Schlaftracker). */
export function KpiTile({
  icon,
  color,
  label,
  value,
  valueColor,
  palette,
}: {
  icon: string;
  color: string;
  label: string;
  value: string;
  valueColor?: string;
  palette: HealthPalette;
}) {
  return (
    <TintedGlass color={color} style={styles.kpiTile}>
      <View style={styles.kpiInner} accessible accessibilityLabel={`${label}: ${value}`}>
        <View style={styles.kpiHeader}>
          <IconSymbol name={icon as any} size={12} color={color} />
          <ThemedText style={[TYPOGRAPHY.label, styles.kpiLabel, { color: palette.textSecondary }]} numberOfLines={1}>{label}</ThemedText>
        </View>
        <ThemedText
          style={[METRIC_TEXT, styles.kpiValue, { color: valueColor ?? (palette.isDark ? palette.textPrimary : PRIMARY) }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {value}
        </ThemedText>
      </View>
    </TintedGlass>
  );
}

/** Kombinierte Kachel: Wert + Label, Tippen trägt direkt etwas ein. */
export function QuickValueTile({
  icon,
  color,
  label,
  value,
  valueColor,
  onPress,
  disabled,
  accessibilityHint,
  palette,
}: {
  icon: string;
  color: string;
  label: string;
  value: string;
  valueColor?: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityHint?: string;
  palette: HealthPalette;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.kpiTile, { opacity: pressed || disabled ? 0.65 : 1 }]}
    >
      <TintedGlass color={color} style={styles.quickValueCard}>
        <View style={styles.quickValueInner}>
          <View style={[styles.plusBadge, { backgroundColor: tint(color, 0.18) }]}>
            <IconSymbol name="plus" size={12} color={color} />
          </View>
          <IconCircle name={icon} color={color} size={40} />
          <ThemedText
            style={[METRIC_TEXT, styles.quickValue, { color: valueColor ?? (palette.isDark ? palette.textPrimary : PRIMARY) }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {value}
          </ThemedText>
          <ThemedText style={[TYPOGRAPHY.label, styles.quickLabel, { color: palette.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {label}
          </ThemedText>
        </View>
      </TintedGlass>
    </Pressable>
  );
}

export const HEALTH_COLORS = {
  temperature: '#E5534B',
  medication: '#8E4EC6',
  symptom: '#E8833A',
  checkup: '#3E8EDE',
  success: '#2E9D5B',
};

const styles = StyleSheet.create({
  tinted: { borderRadius: CONTENT_LAYOUT.cardRadius, overflow: 'hidden' },
  kpiTile: { flex: 1, minWidth: 0 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: SECTION_GAP_TOP, marginBottom: SECTION_GAP_BOTTOM },
  sectionTitleText: { flex: 1 },
  quickValueCard: { flex: 1 },
  quickValueInner: { alignItems: 'center', paddingVertical: CONTENT_LAYOUT.compactPadding, paddingHorizontal: 8, gap: 4, minHeight: 132, justifyContent: 'center' },
  quickValue: { textAlign: 'center', width: '100%', fontVariant: ['tabular-nums'], marginTop: 2 },
  quickLabel: { textAlign: 'center', width: '100%' },
  plusBadge: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  kpiInner: { padding: CONTENT_LAYOUT.compactPadding, minHeight: 88, justifyContent: 'center' },
  kpiHeader: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 },
  kpiLabel: { flexShrink: 1 },
  kpiValue: { textAlign: 'center', width: '100%', fontVariant: ['tabular-nums'] },
  iconCircle: { alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  pillText: { fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
  rowText: { flex: 1, minWidth: 0 },
  rowFooter: { marginTop: 6 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 40,
    justifyContent: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionLabel: {
    marginBottom: 8,
  },
});
