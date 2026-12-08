// Innenabstand und Inhalts-Layout gehören in den Glas-Container, nicht an den
// äußeren Rahmen: Sonst sitzt der Inhalt bündig an der runden Glaskante und
// wird links/rechts abgeschnitten, und Reihen-Layouts (flexDirection, gap)
// greifen nicht, weil der Rahmen nur ein einziges Kind (den Container) hat.
const LIQUID_GLASS_INNER_STYLE_KEYS = new Set([
  'padding',
  'paddingHorizontal',
  'paddingVertical',
  'paddingTop',
  'paddingBottom',
  'paddingLeft',
  'paddingRight',
  'paddingStart',
  'paddingEnd',
  'paddingBlock',
  'paddingBlockStart',
  'paddingBlockEnd',
  'paddingInline',
  'paddingInlineStart',
  'paddingInlineEnd',
  'flexDirection',
  'flexWrap',
  'alignItems',
  'alignContent',
  'justifyContent',
  'gap',
  'rowGap',
  'columnGap',
]);

export function splitLiquidGlassStyle(flattenedStyle: Record<string, any> | undefined | null) {
  const outerStyle: Record<string, any> = {};
  const innerStyle: Record<string, any> = {};
  if (!flattenedStyle) return { outerStyle, innerStyle };
  for (const key of Object.keys(flattenedStyle)) {
    if (LIQUID_GLASS_INNER_STYLE_KEYS.has(key)) {
      innerStyle[key] = flattenedStyle[key];
    } else {
      outerStyle[key] = flattenedStyle[key];
    }
  }
  return { outerStyle, innerStyle };
}
