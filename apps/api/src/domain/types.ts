import type {
  CaptureWarning,
  ConfidenceBand,
  FitPreference,
  MeasurementKey,
  NormalizedMeasurement,
  RawMetricInput,
  SizeRegion,
  SizingBlock,
  UnitPreference,
  GarmentRecommendation,
} from '../../../../packages/sizing-engine/src/types.ts';
import type { ScanStatus } from '../../../../packages/contracts/src/events.ts';

export interface ConsentRecord {
  id: string;
  userId: string;
  policyVersion: string;
  consentScope: 'temporary_pose_and_mesh_extraction';
  grantedAt: string;
  revokedAt: string | null;
  retentionTtlMinutes: number;
  appVersion: string | null;
}

export interface ProfileRecord {
  id: string;
  userId: string;
  displayName: string;
  relationship: 'self' | 'partner' | 'child' | 'parent' | 'other';
  sizingBlock: SizingBlock;
  preferredUnit: UnitPreference;
  preferredRegion: SizeRegion;
  defaultFitPreference: FitPreference;
  heightAnchorCm: number | null;
  weightAnchorKg: number | null;
  manualCollarCm: number | null;
  createdAt: string;
}

export interface ScanRecord {
  id: string;
  userId: string;
  profileId: string;
  consentId: string;
  status: ScanStatus;
  progressPct: number;
  frontObjectKey: string;
  sideObjectKey: string;
  uploadExpiresAt: string;
  objectTtlExpiresAt: string;
  photosDeletedAt: string | null;
  sizingBlockSnapshot: SizingBlock;
  heightAnchorCm: number | null;
  weightAnchorKg: number | null;
  captureWarnings: CaptureWarning[];
  cvModelVersion: string | null;
  sizingEngineVersion: string | null;
  overallConfidencePct: number | null;
  overallConfidenceBand: ConfidenceBand | null;
  rawMeasurements: RawMetricInput[];
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface MeasurementHistoryPoint {
  scanId: string;
  profileId: string;
  recordedAt: string;
  key: MeasurementKey;
  valueCm: number;
  valueIn: number;
  stdDevCm: number;
}

export interface AuditLogRecord {
  id: string;
  actorType: 'user' | 'system' | 'cv_worker';
  actorId: string;
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ScanResultDto {
  scanId: string;
  status: ScanStatus;
  overallConfidencePct: number;
  overallConfidenceBand: ConfidenceBand;
  photosDeletedAt: string | null;
  fitPref: FitPreference;
  region: SizeRegion;
  edgeCaseWarnings: string[];
  measurements: NormalizedMeasurement[];
  recommendations: GarmentRecommendation[];
}

export interface ProgressNotification {
  scanId: string;
  eventType: ScanStatus | 'failed';
  progressPct: number;
  photosDeletedAt: string | null;
  timestamp: string;
  message: string;
}
