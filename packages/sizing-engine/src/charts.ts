import type {
  FitPreference,
  GarmentCategorySpec,
  GarmentGroup,
  SizeBand,
  SizingBlock,
} from './types.ts';

/**
 * Mirrors packages/db/seeds/001_size_charts_seed.sql so backend and mobile
 * share identical deterministic sizing math.
 */
export const GARMENT_CATEGORIES: readonly GarmentCategorySpec[] = [
  {
    id: 'tshirt',
    displayName: 'T-Shirt',
    group: 'tops',
    primaryMetric: 'chest_bust',
    secondaryMetric: 'shoulder_width',
    stretchClass: 'medium_stretch',
    baseEaseCm: 0.0,
    stretchAllowanceCm: 2.5,
    betweenSizeMarginCm: 1.8,
    note: 'Jersey knit drapes naturally over chest',
  },
  {
    id: 'polo',
    displayName: 'Polo Shirt',
    group: 'tops',
    primaryMetric: 'chest_bust',
    secondaryMetric: 'shoulder_width',
    stretchClass: 'low_stretch',
    baseEaseCm: 1.0,
    stretchAllowanceCm: 1.5,
    betweenSizeMarginCm: 1.8,
    note: 'Pique cotton; slight wash shrinkage accounted',
  },
  {
    id: 'formal_shirt',
    displayName: 'Formal Shirt',
    group: 'tops',
    primaryMetric: 'chest_bust',
    secondaryMetric: 'neck_collar',
    stretchClass: 'rigid',
    baseEaseCm: 2.4,
    stretchAllowanceCm: 0.0,
    betweenSizeMarginCm: 1.6,
    note: 'Woven non-stretch; prioritizes chest + collar room',
  },
  {
    id: 'hoodie',
    displayName: 'Hoodie',
    group: 'tops',
    primaryMetric: 'chest_bust',
    secondaryMetric: 'sleeve',
    stretchClass: 'low_stretch',
    baseEaseCm: 3.6,
    stretchAllowanceCm: 1.2,
    betweenSizeMarginCm: 2.0,
    note: 'Heavy fleece with layering allowance',
  },
  {
    id: 'jeans_trousers',
    displayName: 'Jeans / Trousers',
    group: 'bottoms',
    primaryMetric: 'waist',
    secondaryMetric: 'inseam',
    stretchClass: 'low_stretch',
    baseEaseCm: 0.5,
    stretchAllowanceCm: 1.0,
    betweenSizeMarginCm: 1.5,
    note: 'Rigid/low-stretch waist; true numeric fit',
  },
  {
    id: 'track_pants',
    displayName: 'Track Pants',
    group: 'bottoms',
    primaryMetric: 'hip',
    secondaryMetric: 'waist',
    stretchClass: 'high_stretch',
    baseEaseCm: 2.2,
    stretchAllowanceCm: 4.0,
    betweenSizeMarginCm: 1.9,
    note: 'Elastic drawcord waist; hip-led athletic ease',
  },
  {
    id: 'joggers',
    displayName: 'Joggers',
    group: 'bottoms',
    primaryMetric: 'hip',
    secondaryMetric: 'thigh',
    stretchClass: 'high_stretch',
    baseEaseCm: 1.6,
    stretchAllowanceCm: 3.5,
    betweenSizeMarginCm: 1.8,
    note: 'Tapered cuff with knit/fleece stretch',
  },
  {
    id: 'shorts',
    displayName: 'Shorts',
    group: 'bottoms',
    primaryMetric: 'hip',
    secondaryMetric: 'thigh',
    stretchClass: 'medium_stretch',
    baseEaseCm: 1.8,
    stretchAllowanceCm: 2.5,
    betweenSizeMarginCm: 1.8,
    note: 'Balanced thigh and stride opening',
  },
  {
    id: 'collar_neck',
    displayName: 'Collar / Neck',
    group: 'collar',
    primaryMetric: 'neck_collar',
    stretchClass: 'rigid',
    baseEaseCm: 1.2,
    stretchAllowanceCm: 0.0,
    betweenSizeMarginCm: 0.5,
    note: 'Two-finger dress shirt collar ease',
  },
];

export const FIT_PREFERENCE_DELTA_CM: Record<FitPreference, Record<GarmentGroup, number>> = {
  slim: { tops: -2.2, bottoms: -1.4, collar: -0.2 },
  regular: { tops: 0.0, bottoms: 0.0, collar: 0.0 },
  relaxed: { tops: 3.2, bottoms: 2.8, collar: 0.6 },
};

export const TOPS_CHARTS: Record<SizingBlock, readonly SizeBand[]> = {
  male: [
    { alpha: 'XS', minCm: 84, maxCm: 90.9, regions: { ALPHA: 'XS', IN: 'IN 34', US: 'US 34', UK: 'UK 34', EU: 'EU 44' } },
    { alpha: 'S', minCm: 91, maxCm: 95.9, regions: { ALPHA: 'S', IN: 'IN 36', US: 'US 36', UK: 'UK 36', EU: 'EU 46' } },
    { alpha: 'M', minCm: 96, maxCm: 100.9, regions: { ALPHA: 'M', IN: 'IN 38', US: 'US 38', UK: 'UK 38', EU: 'EU 48' } },
    { alpha: 'L', minCm: 101, maxCm: 106.9, regions: { ALPHA: 'L', IN: 'IN 40', US: 'US 40', UK: 'UK 40', EU: 'EU 50' } },
    { alpha: 'XL', minCm: 107, maxCm: 112.9, regions: { ALPHA: 'XL', IN: 'IN 42', US: 'US 42', UK: 'UK 42', EU: 'EU 52' } },
    { alpha: 'XXL', minCm: 113, maxCm: 121.0, regions: { ALPHA: 'XXL', IN: 'IN 44', US: 'US 44', UK: 'UK 44', EU: 'EU 54' } },
  ],
  female: [
    { alpha: 'XS', minCm: 78, maxCm: 82.9, regions: { ALPHA: 'XS', IN: 'IN 30', US: 'US 2', UK: 'UK 6', EU: 'EU 34' } },
    { alpha: 'S', minCm: 83, maxCm: 87.9, regions: { ALPHA: 'S', IN: 'IN 32', US: 'US 4', UK: 'UK 8', EU: 'EU 36' } },
    { alpha: 'M', minCm: 88, maxCm: 92.9, regions: { ALPHA: 'M', IN: 'IN 34', US: 'US 6', UK: 'UK 10', EU: 'EU 38' } },
    { alpha: 'L', minCm: 93, maxCm: 98.9, regions: { ALPHA: 'L', IN: 'IN 36', US: 'US 8', UK: 'UK 12', EU: 'EU 40' } },
    { alpha: 'XL', minCm: 99, maxCm: 104.9, regions: { ALPHA: 'XL', IN: 'IN 38', US: 'US 10', UK: 'UK 14', EU: 'EU 42' } },
    { alpha: 'XXL', minCm: 105, maxCm: 113.0, regions: { ALPHA: 'XXL', IN: 'IN 40', US: 'US 12', UK: 'UK 16', EU: 'EU 44' } },
  ],
};

export const ATHLETIC_BOTTOMS_CHARTS: Record<SizingBlock, readonly SizeBand[]> = {
  male: [
    { alpha: 'XS', minCm: 86, maxCm: 90.9, regions: { ALPHA: 'XS', IN: 'IN 28', US: 'US XS', UK: 'UK XS', EU: 'EU 44' } },
    { alpha: 'S', minCm: 91, maxCm: 95.9, regions: { ALPHA: 'S', IN: 'IN 30', US: 'US S', UK: 'UK S', EU: 'EU 46' } },
    { alpha: 'M', minCm: 96, maxCm: 100.9, regions: { ALPHA: 'M', IN: 'IN 32', US: 'US M', UK: 'UK M', EU: 'EU 48' } },
    { alpha: 'L', minCm: 101, maxCm: 106.9, regions: { ALPHA: 'L', IN: 'IN 34', US: 'US L', UK: 'UK L', EU: 'EU 50' } },
    { alpha: 'XL', minCm: 107, maxCm: 112.9, regions: { ALPHA: 'XL', IN: 'IN 36', US: 'US XL', UK: 'UK XL', EU: 'EU 52' } },
    { alpha: 'XXL', minCm: 113, maxCm: 121.0, regions: { ALPHA: 'XXL', IN: 'IN 38', US: 'US XXL', UK: 'UK XXL', EU: 'EU 54' } },
  ],
  female: [
    { alpha: 'XS', minCm: 84, maxCm: 89.9, regions: { ALPHA: 'XS', IN: 'IN 26', US: 'US 2', UK: 'UK 6', EU: 'EU 34' } },
    { alpha: 'S', minCm: 90, maxCm: 94.9, regions: { ALPHA: 'S', IN: 'IN 28', US: 'US 4', UK: 'UK 8', EU: 'EU 36' } },
    { alpha: 'M', minCm: 95, maxCm: 99.9, regions: { ALPHA: 'M', IN: 'IN 30', US: 'US 6', UK: 'UK 10', EU: 'EU 38' } },
    { alpha: 'L', minCm: 100, maxCm: 105.9, regions: { ALPHA: 'L', IN: 'IN 32', US: 'US 8', UK: 'UK 12', EU: 'EU 40' } },
    { alpha: 'XL', minCm: 106, maxCm: 111.9, regions: { ALPHA: 'XL', IN: 'IN 34', US: 'US 10', UK: 'UK 14', EU: 'EU 42' } },
    { alpha: 'XXL', minCm: 112, maxCm: 120.0, regions: { ALPHA: 'XXL', IN: 'IN 36', US: 'US 12', UK: 'UK 16', EU: 'EU 44' } },
  ],
};

export const JEANS_WAIST_CHARTS: Record<SizingBlock, readonly SizeBand[]> = {
  male: [
    { alpha: 'XS', minCm: 69, maxCm: 73.9, regions: { ALPHA: 'XS', IN: '28', US: '28', UK: '28', EU: 'EU 44' } },
    { alpha: 'S', minCm: 74, maxCm: 78.9, regions: { ALPHA: 'S', IN: '30', US: '30', UK: '30', EU: 'EU 46' } },
    { alpha: 'M', minCm: 79, maxCm: 83.9, regions: { ALPHA: 'M', IN: '32', US: '32', UK: '32', EU: 'EU 48' } },
    { alpha: 'L', minCm: 84, maxCm: 88.9, regions: { ALPHA: 'L', IN: '34', US: '34', UK: '34', EU: 'EU 50' } },
    { alpha: 'XL', minCm: 89, maxCm: 94.9, regions: { ALPHA: 'XL', IN: '36', US: '36', UK: '36', EU: 'EU 52' } },
    { alpha: 'XXL', minCm: 95, maxCm: 102.0, regions: { ALPHA: 'XXL', IN: '38', US: '38', UK: '38', EU: 'EU 54' } },
  ],
  female: [
    { alpha: 'XS', minCm: 60, maxCm: 64.9, regions: { ALPHA: 'XS', IN: '24', US: '24', UK: '24', EU: 'EU 34' } },
    { alpha: 'S', minCm: 65, maxCm: 69.9, regions: { ALPHA: 'S', IN: '26', US: '26', UK: '26', EU: 'EU 36' } },
    { alpha: 'M', minCm: 70, maxCm: 74.9, regions: { ALPHA: 'M', IN: '28', US: '28', UK: '28', EU: 'EU 38' } },
    { alpha: 'L', minCm: 75, maxCm: 80.9, regions: { ALPHA: 'L', IN: '30', US: '30', UK: '30', EU: 'EU 40' } },
    { alpha: 'XL', minCm: 81, maxCm: 86.9, regions: { ALPHA: 'XL', IN: '32', US: '32', UK: '32', EU: 'EU 42' } },
    { alpha: 'XXL', minCm: 87, maxCm: 94.0, regions: { ALPHA: 'XXL', IN: '34', US: '34', UK: '34', EU: 'EU 44' } },
  ],
};
