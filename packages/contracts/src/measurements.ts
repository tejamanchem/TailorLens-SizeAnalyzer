export type SizingBlock = 'male' | 'female';
export type UnitPreference = 'in' | 'cm';
export type FitPreference = 'slim' | 'regular' | 'relaxed';
export type ConfidenceBand = 'high' | 'medium' | 'low';
export type MeasurementSource = 'cv_estimate' | 'manual_override';
export type SizeRegion = 'ALPHA' | 'IN' | 'US' | 'UK' | 'EU';
export type FabricStretchClass = 'rigid' | 'low_stretch' | 'medium_stretch' | 'high_stretch';
export type GarmentGroup = 'tops' | 'bottoms' | 'collar';

export const MEASUREMENT_KEYS = [
  'height',
  'shoulder_width',
  'chest_bust',
  'waist',
  'hip',
  'sleeve',
  'inseam',
  'outseam',
  'thigh',
  'neck_collar',
] as const;

export type MeasurementKey = (typeof MEASUREMENT_KEYS)[number];

export interface MeasurementReading {
  key: MeasurementKey;
  valueCm: number;
  valueIn: number;
  stdDevCm: number;
  stdDevIn: number;
  confidencePct: number;
  confidenceBand: ConfidenceBand;
  source: MeasurementSource;
}

export type CaptureWarning =
  | 'baggy_clothing'
  | 'dim_light'
  | 'motion_blur'
  | 'partial_framing'
  | 'missing_height_anchor';
