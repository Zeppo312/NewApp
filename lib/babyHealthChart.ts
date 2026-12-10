import type { HealthEntry } from './babyHealth';

export type FeverChartPoint = {
  id: string;
  x: number;
  y: number;
  celsius: number;
  measuredAt: string;
  fromDiaper: boolean;
};

export type FeverChartGeometry = {
  points: FeverChartPoint[];
  minC: number;
  maxC: number;
  /** y-Position der 38,0-°C-Linie. */
  feverLineY: number;
  /** Horizontale Hilfslinien (ganze Grad). */
  gridLines: { celsius: number; y: number }[];
  path: string;
};

const CHART_MIN_DEFAULT = 36;
const CHART_MAX_DEFAULT = 40;

/**
 * Reine Geometrie für die Fieberkurve (App-SVG und PDF nutzen dieselbe Logik).
 * Die x-Achse ist zeitproportional, die y-Achse umfasst mindestens 36–40 °C.
 */
export const buildFeverChartGeometry = (
  readings: HealthEntry[],
  size: { width: number; height: number; padding?: number },
): FeverChartGeometry => {
  const padding = size.padding ?? 12;
  const values = readings
    .filter((entry) => entry.temperatureC !== null)
    .map((entry) => ({ entry, at: Date.parse(entry.measuredAt), c: entry.temperatureC as number }))
    .filter((item) => Number.isFinite(item.at))
    .sort((a, b) => a.at - b.at);

  const minC = Math.floor(Math.min(CHART_MIN_DEFAULT, ...values.map((item) => item.c)));
  const maxC = Math.ceil(Math.max(CHART_MAX_DEFAULT, ...values.map((item) => item.c)));
  const innerW = Math.max(1, size.width - padding * 2);
  const innerH = Math.max(1, size.height - padding * 2);
  const yFor = (c: number) => padding + innerH - ((c - minC) / (maxC - minC)) * innerH;

  const first = values[0]?.at ?? 0;
  const last = values[values.length - 1]?.at ?? 0;
  const span = last - first;
  const points = values.map((item, index) => ({
    id: item.entry.id,
    x: span > 0
      ? padding + ((item.at - first) / span) * innerW
      : padding + (values.length === 1 ? innerW / 2 : (index / Math.max(1, values.length - 1)) * innerW),
    y: yFor(item.c),
    celsius: item.c,
    measuredAt: item.entry.measuredAt,
    fromDiaper: item.entry.source === 'diaper',
  }));

  const gridLines: { celsius: number; y: number }[] = [];
  for (let c = minC; c <= maxC; c += 1) gridLines.push({ celsius: c, y: yFor(c) });

  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ');

  return { points, minC, maxC, feverLineY: yFor(38), gridLines, path };
};
