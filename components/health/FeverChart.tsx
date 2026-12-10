import { ThemedText } from '@/components/ThemedText';
import { TYPOGRAPHY } from '@/constants/Typography';
import { classifyTemperature, type HealthEntry } from '@/lib/babyHealth';
import { buildFeverChartGeometry } from '@/lib/babyHealthChart';
import { formatDateTime, formatTemperature } from '@/lib/babyHealthTranslations';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { levelColor, type HealthPalette } from './healthUi';

const CHART_HEIGHT = 180;
const LABEL_GUTTER = 30;

export function FeverChart({
  readings,
  palette,
  localeTag,
  accessibilityLabel,
}: {
  readings: HealthEntry[];
  palette: HealthPalette;
  localeTag: string;
  accessibilityLabel: string;
}) {
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width));
  const chartWidth = Math.max(0, width - LABEL_GUTTER);
  const geometry = useMemo(
    () => buildFeverChartGeometry(readings, { width: chartWidth, height: CHART_HEIGHT, padding: 12 }),
    [readings, chartWidth],
  );
  const latest = geometry.points[geometry.points.length - 1];
  const summary = latest
    ? `${accessibilityLabel}: ${geometry.points.length} · ${formatTemperature(latest.celsius, localeTag)} ${formatDateTime(latest.measuredAt, localeTag)}`
    : accessibilityLabel;

  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={summary} style={styles.wrap}>
      {width > 0 && (
        <Svg width={width} height={CHART_HEIGHT}>
          {geometry.gridLines.map((line) => (
            <React.Fragment key={line.celsius}>
              <Line x1={LABEL_GUTTER} x2={width} y1={line.y} y2={line.y} stroke={palette.divider} strokeWidth={1} />
              <SvgText x={0} y={line.y + 4} fontSize={11} fill={palette.textSecondary}>{`${line.celsius}°`}</SvgText>
            </React.Fragment>
          ))}
          <Line
            x1={LABEL_GUTTER}
            x2={width}
            y1={geometry.feverLineY}
            y2={geometry.feverLineY}
            stroke={palette.danger}
            strokeDasharray="5 4"
            strokeWidth={1}
          />
          {geometry.points.length > 1 && (
            <Path
              d={geometry.path}
              transform={`translate(${LABEL_GUTTER},0)`}
              stroke={palette.accent}
              strokeWidth={2.5}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {geometry.points.map((point) => (
            <Circle
              key={point.id}
              cx={point.x + LABEL_GUTTER}
              cy={point.y}
              r={point.fromDiaper ? 4 : 5}
              fill={point.fromDiaper ? 'transparent' : levelColor(classifyTemperature(point.celsius), palette)}
              stroke={levelColor(classifyTemperature(point.celsius), palette)}
              strokeWidth={2}
            />
          ))}
        </Svg>
      )}
      {latest && (
        <View style={styles.axisRow}>
          <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]}>
            {formatDateTime(geometry.points[0].measuredAt, localeTag)}
          </ThemedText>
          {geometry.points.length > 1 && (
            <ThemedText style={[TYPOGRAPHY.caption, { color: palette.textSecondary }]}>
              {formatDateTime(latest.measuredAt, localeTag)}
            </ThemedText>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', marginTop: 8 },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingLeft: LABEL_GUTTER, gap: 8 },
});
