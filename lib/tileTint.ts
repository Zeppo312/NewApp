/**
 * Schnellzugriff-Kacheln tragen helle Pastelltönungen (≈60 % Deckkraft). Im
 * Dunkelmodus bleibt die Schrift hell — dieselbe Tönung würde die Karte dann so
 * stark aufhellen, dass der Text kaum noch lesbar ist (≈2,5–3,7 : 1).
 *
 * Im Dunkelmodus behalten wir daher nur den Farbton und senken die Deckkraft,
 * sodass die dunkle Kartenbasis trägt und heller Text deutlich über 4,5 : 1 liegt.
 */
const DARK_TILE_TINT_ALPHA = 0.16;

const RGBA_PATTERN = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+\s*)?\)$/i;

export function tileTintForScheme(color: string, isDark: boolean): string {
  if (!isDark) return color;
  const match = RGBA_PATTERN.exec(color.trim());
  if (!match) return color;
  const [, r, g, b] = match;
  return `rgba(${r}, ${g}, ${b}, ${DARK_TILE_TINT_ALPHA})`;
}
