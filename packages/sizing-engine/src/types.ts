export type SizingBlock = 'male' | 'female';
export type UnitPreference = 'in' | 'cm';
export type FitPreference = 'slim' | 'regular' | 'relaxed';
export type ConfidenceBand = 'high' | 'medium' | 'low';
export type MeasurementSource = 'cv_estimate' | 'manual_override';
export type SizeRegion = 'ALPHA' | 'IN' | 'US' | 'UK' | 'EU';
export type FabricStretchClass = 'rigid' | 'low_stretch' | 'medium_stretch' | 'high_stretch';
export type GarmentGroup = 'tops' | 'bottoms' | 'collar';

export type MeasurementKey =
  | 'height'
  | 'shoulder_width'
  | 'chest_bust'
  | 'waist'
  | 'hip'
  | 'sleeve'
  | 'inseam'
  | 'outseam'
  | 'thigh'
  | 'neck_collar';

export type GarmentCategoryId =
  | 'tshirt'
  | 'polo'
  | 'formal_shirt'
  | 'hoodie'
  | 'jeans_trousers'
  | 'track_pants'
  | 'joggers'
  | 'shorts'
  | 'collar_neck';

export type CaptureWarning =
  | 'baggy_clothing'
  | 'dim_light'
  | 'motion_blur'
  | 'partial_framing'
  | 'missing_height_anchor';

export interface RawMetricInput {
  key: MeasurementKey;
  valueCm: number;
  stdDevCm: number;
  confidencePct: number;
  source?: MeasurementSource;
}

export interface NormalizedMeasurement {
  key: MeasurementKey;
  valueCm: number;
  valueIn: number;
  stdDevCm: number;
  stdDevIn: number;
  confidencePct: number;
  confidenceBand: ConfidenceBand;
  source: MeasurementSource;
}

export interface GarmentCategorySpec {
  id: GarmentCategoryId;
  displayName: string;
  group: GarmentGroup;
  primaryMetric: MeasurementKey;
  secondaryMetric?: MeasurementKey;
  stretchClass: FabricStretchClass;
  /** Positive garment ease added over raw body measurement (cm). */
  baseEaseCm: number;
  /** Forgiveness provided by fabric stretch (cm). */
  stretchAllowanceCm: number;
  /** Distance from upper band edge (cm) that triggers a "Between X and Y" warning. */
  betweenSizeMarginCm: number;
  note: string;
}

export interface SizeBand {
  alpha: 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
  minCm: number;
  maxCm: number;
  regions: Record<SizeRegion, string>;
}

export interface GarmentRecommendation {
  categoryId: GarmentCategoryId;
  group: GarmentGroup;
  displayName: string;
  sizeLabel: string;
  alphaEquivalent: string;
  secondaryCandidate: string | null;
  isBetweenSizes: boolean;
  appliedEaseCm: number;
  stretchClass: FabricStretchClass;
  source: MeasurementSource;
  confidenceBand: ConfidenceBand;
  explanation: string;
  extras?: {
    inseamIn?: number;
    recommendedShortsInseamIn?: number;
    collarInches?: number;
    collarCm?: number;
  };
}

export interface ComputeSizingInput {
  sizingBlock: SizingBlock;
  fitPref: FitPreference;
  region: SizeRegion;
  measurements: RawMetricInput[];
  captureWarnings?: CaptureWarning[];
  manualCollarOverrideCm?: number | null;
  hasHeightAnchor?: boolean;
}

export interface ComputeSizingOutput {
  engineVersion: string;
  sizingBlock: SizingBlock;
  fitPref: FitPreference;
  region: SizeRegion;
  overallConfidencePct: number;
  overallConfidenceBand: ConfidenceBand;
  measurements: NormalizedMeasurement[];
  recommendations: GarmentRecommendation[];
  edgeCaseWarnings: string[];
}
