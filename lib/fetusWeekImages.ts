import type { ImageSourcePropType } from 'react-native';

/**
 * Vollbild-Renderings für den Schwangerschafts-Wochen-Viewer (SSW 1–42).
 *
 * - SSW 1–4: eigene Illustrationen (Eizelle, Befruchtung, Morula, Blastozyste) – scripts/fetus-render/early.py
 * - SSW 5–11: Carnegie-Stadien 12–23, basierend auf NIH-3D-Modellen von kbrowne (CC BY 4.0, Namensnennung Pflicht)
 * - SSW 12–40: in Blender gerendert, auf Basis der CC0-Grundmodelle von MakeHuman/MPFB
 * - SSW 41/42 zeigen das Blender-Rendering für SSW 40
 *
 * Wochen sind laufende Schwangerschaftswochen (wie `runningWeek`). Carnegie-Zuordnung nach
 * Tagen ab Befruchtung + ca. 14 Tage, daher „ca.“.
 */
export type FetusImageSource =
  | { kind: 'early' }
  | { kind: 'carnegie'; stage: number; nihId: string; url: string }
  | { kind: 'makehuman' };

export type FetusWeekImage = { image: ImageSourcePropType; source: FetusImageSource };

const carnegie = (stage: number, id: number): FetusImageSource => ({
  kind: 'carnegie',
  stage,
  nihId: `3DPX-0${id}`,
  url: `https://3d.nih.gov/entries/${id}`,
});

const CS12 = { image: require('@/assets/images/fetus-weeks/embryo-cs12.webp'), source: carnegie(12, 16955) };

const WEEKS: Record<number, FetusWeekImage> = {
  1: { image: require('@/assets/images/fetus-weeks/week-01.webp'), source: { kind: 'early' } },
  2: { image: require('@/assets/images/fetus-weeks/week-02.webp'), source: { kind: 'early' } },
  3: { image: require('@/assets/images/fetus-weeks/week-03.webp'), source: { kind: 'early' } },
  4: { image: require('@/assets/images/fetus-weeks/week-04.webp'), source: { kind: 'early' } },
  5: CS12,
  6: CS12,
  7: { image: require('@/assets/images/fetus-weeks/embryo-cs14.webp'), source: carnegie(14, 16954) },
  8: { image: require('@/assets/images/fetus-weeks/embryo-cs16.webp'), source: carnegie(16, 16953) },
  9: { image: require('@/assets/images/fetus-weeks/embryo-cs18.webp'), source: carnegie(18, 16952) },
  10: { image: require('@/assets/images/fetus-weeks/embryo-cs20.webp'), source: carnegie(20, 16951) },
  11: { image: require('@/assets/images/fetus-weeks/embryo-cs23.webp'), source: carnegie(23, 16950) },
  12: { image: require('@/assets/images/fetus-weeks/week-12.webp'), source: { kind: 'makehuman' } },
  13: { image: require('@/assets/images/fetus-weeks/week-13.webp'), source: { kind: 'makehuman' } },
  14: { image: require('@/assets/images/fetus-weeks/week-14.webp'), source: { kind: 'makehuman' } },
  15: { image: require('@/assets/images/fetus-weeks/week-15.webp'), source: { kind: 'makehuman' } },
  16: { image: require('@/assets/images/fetus-weeks/week-16.webp'), source: { kind: 'makehuman' } },
  17: { image: require('@/assets/images/fetus-weeks/week-17.webp'), source: { kind: 'makehuman' } },
  18: { image: require('@/assets/images/fetus-weeks/week-18.webp'), source: { kind: 'makehuman' } },
  19: { image: require('@/assets/images/fetus-weeks/week-19.webp'), source: { kind: 'makehuman' } },
  20: { image: require('@/assets/images/fetus-weeks/week-20.webp'), source: { kind: 'makehuman' } },
  21: { image: require('@/assets/images/fetus-weeks/week-21.webp'), source: { kind: 'makehuman' } },
  22: { image: require('@/assets/images/fetus-weeks/week-22.webp'), source: { kind: 'makehuman' } },
  23: { image: require('@/assets/images/fetus-weeks/week-23.webp'), source: { kind: 'makehuman' } },
  24: { image: require('@/assets/images/fetus-weeks/week-24.webp'), source: { kind: 'makehuman' } },
  25: { image: require('@/assets/images/fetus-weeks/week-25.webp'), source: { kind: 'makehuman' } },
  26: { image: require('@/assets/images/fetus-weeks/week-26.webp'), source: { kind: 'makehuman' } },
  27: { image: require('@/assets/images/fetus-weeks/week-27.webp'), source: { kind: 'makehuman' } },
  28: { image: require('@/assets/images/fetus-weeks/week-28.webp'), source: { kind: 'makehuman' } },
  29: { image: require('@/assets/images/fetus-weeks/week-29.webp'), source: { kind: 'makehuman' } },
  30: { image: require('@/assets/images/fetus-weeks/week-30.webp'), source: { kind: 'makehuman' } },
  31: { image: require('@/assets/images/fetus-weeks/week-31.webp'), source: { kind: 'makehuman' } },
  32: { image: require('@/assets/images/fetus-weeks/week-32.webp'), source: { kind: 'makehuman' } },
  33: { image: require('@/assets/images/fetus-weeks/week-33.webp'), source: { kind: 'makehuman' } },
  34: { image: require('@/assets/images/fetus-weeks/week-34.webp'), source: { kind: 'makehuman' } },
  35: { image: require('@/assets/images/fetus-weeks/week-35.webp'), source: { kind: 'makehuman' } },
  36: { image: require('@/assets/images/fetus-weeks/week-36.webp'), source: { kind: 'makehuman' } },
  37: { image: require('@/assets/images/fetus-weeks/week-37.webp'), source: { kind: 'makehuman' } },
  38: { image: require('@/assets/images/fetus-weeks/week-38.webp'), source: { kind: 'makehuman' } },
  39: { image: require('@/assets/images/fetus-weeks/week-39.webp'), source: { kind: 'makehuman' } },
  40: { image: require('@/assets/images/fetus-weeks/week-40.webp'), source: { kind: 'makehuman' } },
};

export const FETUS_VIEWER_FIRST_WEEK = 1;
export const FETUS_VIEWER_LAST_WEEK = 42;

export const getFetusWeekImage = (week: number): FetusWeekImage => {
  const w = Math.min(Math.max(Math.round(week), 1), 40);
  return WEEKS[w];
};

export const CC_BY_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const MAKEHUMAN_LICENSE_URL = 'https://static.makehumancommunity.org/about/license.html';
export const FETAL_HEAD_ATLAS_URL = 'https://www.ebi.ac.uk/biostudies/studies/S-BSST1227';
