export type CaptureStep =
  | 'idle'
  | 'front_align'
  | 'side_align'
  | 'review'
  | 'uploading'
  | 'submitted'
  | 'error';

export type CaptureWarningCode =
  | 'baggy_clothing'
  | 'dim_light'
  | 'motion_blur'
  | 'partial_framing';

export interface CapturedFrame {
  uri: string;
  width: number;
  height: number;
  capturedAt: string;
  exifStripped: boolean;
  base64?: string;
  source?: 'camera' | 'gallery';
}

export interface FrameQualityResult {
  lightingOk: boolean;
  sharpnessOk: boolean;
  fullBodyFramed: boolean;
  baggyClothingSuspected: boolean;
  warnings: CaptureWarningCode[];
  canCapture: boolean;
  hint: string;
}

export interface CaptureState {
  step: CaptureStep;
  frontFrame: CapturedFrame | null;
  sideFrame: CapturedFrame | null;
  warnings: CaptureWarningCode[];
  errorMessage: string | null;
}

export type CaptureEvent =
  | { type: 'START' }
  | { type: 'CAPTURE_FRONT'; frame: CapturedFrame; warnings?: CaptureWarningCode[] }
  | { type: 'CAPTURE_SIDE'; frame: CapturedFrame; warnings?: CaptureWarningCode[] }
  | { type: 'RETAKE_FRONT' }
  | { type: 'RETAKE_SIDE' }
  | { type: 'BEGIN_UPLOAD' }
  | { type: 'UPLOAD_SUCCESS' }
  | { type: 'UPLOAD_FAILED'; message: string }
  | { type: 'RESET' };
