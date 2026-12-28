import type { CaptureWarningCode, FrameQualityResult } from './types.ts';

export interface OnDeviceFrameTelemetry {
  /** Normalized mean frame luminance (0 = pitch black, 1 = blown out). */
  meanLuminance: number;
  /** Laplacian focus variance proxy (higher = sharper). */
  blurVariance: number;
  /** Normalized bounding box height of detected person (0..1 of frame height). */
  personHeightRatio: number;
  /** Normalized top Y & bottom Y of person bounding box (0 = top, 1 = bottom). */
  bboxTopY: number;
  bboxBottomY: number;
  /** Ratio of torso silhouette width to shoulder width (> 1.18 often indicates baggy outerwear). */
  torsoToShoulderWidthRatio: number;
}

export const FRAME_THRESHOLDS = {
  minLuminance: 0.25,
  maxLuminance: 0.9,
  minBlurVariance: 120,
  minPersonHeightRatio: 0.62,
  minMarginY: 0.03,
  baggyRatioThreshold: 1.18,
} as const;

/**
 * Evaluates lightweight on-device telemetry from VisionCamera frame processors
 * (or simulated inputs on Expo Go / unit tests) before enabling the shutter.
 */
export function evaluateFrameQuality(t: OnDeviceFrameTelemetry): FrameQualityResult {
  const warnings: CaptureWarningCode[] = [];

  const lightingOk =
    t.meanLuminance >= FRAME_THRESHOLDS.minLuminance &&
    t.meanLuminance <= FRAME_THRESHOLDS.maxLuminance;
  if (!lightingOk) warnings.push('dim_light');

  const sharpnessOk = t.blurVariance >= FRAME_THRESHOLDS.minBlurVariance;
  if (!sharpnessOk) warnings.push('motion_blur');

  const fullBodyFramed =
    t.personHeightRatio >= FRAME_THRESHOLDS.minPersonHeightRatio &&
    t.bboxTopY >= FRAME_THRESHOLDS.minMarginY &&
    t.bboxBottomY <= 1 - FRAME_THRESHOLDS.minMarginY;
  if (!fullBodyFramed) warnings.push('partial_framing');

  // Baggy clothing emits a non-blocking warning so users can still proceed if desired,
  // while flagging wider confidence bands for the sizing engine.
  const baggyClothingSuspected = t.torsoToShoulderWidthRatio > FRAME_THRESHOLDS.baggyRatioThreshold;
  if (baggyClothingSuspected) warnings.push('baggy_clothing');

  const canCapture = lightingOk && sharpnessOk && fullBodyFramed;

  let hint = 'Hold steady and tap capture.';
  if (!fullBodyFramed) hint = 'Step back so head and feet fit inside the guide.';
  else if (!lightingOk) hint = 'Move to brighter, even lighting facing a window.';
  else if (!sharpnessOk) hint = 'Stabilize the phone against a flat surface.';
  else if (baggyClothingSuspected) hint = 'Tip: Fitted clothing improves chest & waist accuracy.';

  return {
    lightingOk,
    sharpnessOk,
    fullBodyFramed,
    baggyClothingSuspected,
    warnings,
    canCapture,
    hint,
  };
}
