import type {
  CaptureWarning,
  ConfidenceBand,
  MeasurementKey,
  SizingBlock,
} from './measurements.ts';

export type ScanStatus =
  | 'pending_upload'
  | 'photo_uploaded'
  | 'pose_extracted'
  | 'mesh_fitted'
  | 'sizing_computed'
  | 'failed'
  | 'expired';

export interface EventEnvelope<TType extends string, TPayload> {
  eventId: string;
  eventType: TType;
  schemaVersion: '1.0';
  scanId: string;
  profileId: string;
  occurredAt: string;
  payload: TPayload;
}

export type PhotoUploadedEvent = EventEnvelope<
  'photo.uploaded',
  {
    frontObjectKey: string;
    sideObjectKey: string;
    sizingBlock: SizingBlock;
    heightAnchorCm?: number | null;
    weightAnchorKg?: number | null;
    captureWarnings: CaptureWarning[];
  }
>;

export type PoseExtractedEvent = EventEnvelope<
  'pose.extracted',
  {
    progressPct: 35;
    frontPoseScore: number;
    sidePoseScore: number;
    silhouetteCoveragePct: number;
    detectedWarnings: CaptureWarning[];
  }
>;

export interface RawMetricEstimate {
  key: MeasurementKey;
  valueCm: number;
  stdDevCm: number;
  confidencePct: number;
}

export type MeshFittedEvent = EventEnvelope<
  'mesh.fitted',
  {
    progressPct: 75;
    cvModelVersion: string;
    photosDeletedAt: string;
    scaleSource: 'height_anchor' | 'population_prior';
    measurements: RawMetricEstimate[];
    overallConfidencePct: number;
    overallConfidenceBand: ConfidenceBand;
  }
>;

export type SizingComputedEvent = EventEnvelope<
  'sizing.computed',
  {
    progressPct: 100;
    sizingEngineVersion: string;
    recommendationCount: number;
    betweenSizeCount: number;
    completedAt: string;
  }
>;

export type TailorLensPipelineEvent =
  | PhotoUploadedEvent
  | PoseExtractedEvent
  | MeshFittedEvent
  | SizingComputedEvent;
