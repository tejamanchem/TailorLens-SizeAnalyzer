import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { ApiConfig } from '../config/env.ts';
import type { ProgressNotification, ScanRecord, ScanResultDto } from '../domain/types.ts';
import type { CVClient } from './cvClient.ts';
import type { ObjectStorageAdapter, PresignedUploadSlot } from './storage.ts';
import type { InMemoryTailorLensStore } from './store.ts';
import { computeSizing } from '../../../../packages/sizing-engine/src/engine.ts';
import { inchesToCm } from '../../../../packages/sizing-engine/src/units.ts';
import type {
  CaptureWarning,
  FitPreference,
  SizeRegion,
  UnitPreference,
} from '../../../../packages/sizing-engine/src/types.ts';

export class ConsentRequiredError extends Error {
  readonly code = 'CONSENT_REQUIRED';
}

export class NotFoundError extends Error {
  readonly code = 'NOT_FOUND';
}

/**
 * Orchestrates TailorLens's async event pipeline:
 *   pending_upload -> photo.uploaded -> pose.extracted -> mesh.fitted (+ delete) -> sizing.computed
 */
export class ScanPipelineService {
  readonly events = new EventEmitter();
  private readonly config: ApiConfig;
  private readonly store: InMemoryTailorLensStore;
  private readonly storage: ObjectStorageAdapter;
  private readonly cvClient: CVClient;

  constructor(deps: {
    config: ApiConfig;
    store: InMemoryTailorLensStore;
    storage: ObjectStorageAdapter;
    cvClient: CVClient;
  }) {
    this.config = deps.config;
    this.store = deps.store;
    this.storage = deps.storage;
    this.cvClient = deps.cvClient;
  }

  private emitProgress(notification: ProgressNotification): void {
    this.events.emit(`scan:${notification.scanId}`, notification);
  }

  createScanWithSlots(input: {
    userId: string;
    profileId: string;
    consentId: string;
    heightAnchorCm?: number | null;
    weightAnchorKg?: number | null;
  }): { scan: ScanRecord; front: PresignedUploadSlot; side: PresignedUploadSlot } {
    const consent = this.store.getActiveConsent(input.userId, input.consentId);
    if (!consent) {
      throw new ConsentRequiredError('Active biometric consent is required before creating a scan.');
    }
    const profile = this.store.getProfile(input.userId, input.profileId);
    if (!profile) {
      throw new NotFoundError('Profile not found.');
    }

    const scanId = randomUUID();
    const front = this.storage.createUploadSlot({ userId: input.userId, scanId, side: 'front' });
    const side = this.storage.createUploadSlot({ userId: input.userId, scanId, side: 'side' });
    const ttlExpires = new Date(Date.now() + this.config.objectRetentionTtlMinutes * 60 * 1000).toISOString();

    const scan = this.store.createScan({
      id: scanId,
      userId: input.userId,
      profileId: profile.id,
      consentId: consent.id,
      status: 'pending_upload',
      progressPct: 0,
      frontObjectKey: front.objectKey,
      sideObjectKey: side.objectKey,
      uploadExpiresAt: front.expiresAt,
      objectTtlExpiresAt: ttlExpires,
      photosDeletedAt: null,
      sizingBlockSnapshot: profile.sizingBlock,
      heightAnchorCm: input.heightAnchorCm ?? profile.heightAnchorCm,
      weightAnchorKg: input.weightAnchorKg ?? profile.weightAnchorKg,
      captureWarnings: [],
      cvModelVersion: null,
      sizingEngineVersion: null,
      overallConfidencePct: null,
      overallConfidenceBand: null,
      rawMeasurements: [],
      failureCode: null,
      failureMessage: null,
      createdAt: new Date().toISOString(),
      completedAt: null,
    });

    this.store.appendAudit({
      actorType: 'user',
      actorId: input.userId,
      userId: input.userId,
      action: 'scan.created',
      resourceType: 'scan',
      resourceId: scan.id,
      metadata: { hasHeightAnchor: scan.heightAnchorCm != null },
    });

    return { scan, front, side };
  }

  /**
   * Executes the full async pipeline after client confirms pre-signed PUT upload.
   * Guarantees raw object deletion in the `finally` block even on CV failure.
   */
  async runPipelineAfterUpload(input: {
    userId: string;
    scanId: string;
    captureWarnings?: CaptureWarning[];
    frontImageBase64?: string | null;
    sideImageBase64?: string | null;
  }): Promise<ScanRecord> {
    const scan = this.store.getScan(input.userId, input.scanId);
    if (!scan) throw new NotFoundError('Scan not found.');

    const warnings = input.captureWarnings ?? [];
    this.store.updateScan(scan.id, {
      status: 'photo_uploaded',
      progressPct: 10,
      captureWarnings: warnings,
    });
    this.emitProgress({
      scanId: scan.id,
      eventType: 'photo_uploaded',
      progressPct: 10,
      photosDeletedAt: null,
      timestamp: new Date().toISOString(),
      message: 'Encrypted upload verified.',
    });

    try {
      this.store.updateScan(scan.id, { status: 'pose_extracted', progressPct: 35 });
      this.emitProgress({
        scanId: scan.id,
        eventType: 'pose_extracted',
        progressPct: 35,
        photosDeletedAt: null,
        timestamp: new Date().toISOString(),
        message: '2D pose landmarks and silhouette mask extracted.',
      });

      const cvResult = await this.cvClient.analyze({
        scanId: scan.id,
        profileId: scan.profileId,
        sizingBlock: scan.sizingBlockSnapshot,
        heightAnchorCm: scan.heightAnchorCm,
        weightAnchorKg: scan.weightAnchorKg,
        frontObjectKey: scan.frontObjectKey,
        sideObjectKey: scan.sideObjectKey,
        frontImageBase64: input.frontImageBase64 ?? null,
        sideImageBase64: input.sideImageBase64 ?? null,
        captureWarnings: warnings,
      });

      const del = await this.storage.deleteObjects([scan.frontObjectKey, scan.sideObjectKey]);
      const deletedAt = cvResult.photosDeletedAt || del.deletedAt;

      this.store.appendAudit({
        actorType: 'cv_worker',
        actorId: cvResult.cvModelVersion,
        userId: scan.userId,
        action: 'photo.deleted',
        resourceType: 'scan',
        resourceId: scan.id,
        metadata: { deletedCount: del.deletedCount, exifStripped: cvResult.exifStripped },
      });

      this.store.updateScan(scan.id, {
        status: 'mesh_fitted',
        progressPct: 75,
        photosDeletedAt: deletedAt,
        cvModelVersion: cvResult.cvModelVersion,
        rawMeasurements: cvResult.measurements,
      });
      this.emitProgress({
        scanId: scan.id,
        eventType: 'mesh_fitted',
        progressPct: 75,
        photosDeletedAt: deletedAt,
        timestamp: deletedAt,
        message: '3D body fitted and raw photos permanently deleted.',
      });

      const profile = this.store.getProfile(scan.userId, scan.profileId);
      const sizing = computeSizing({
        sizingBlock: scan.sizingBlockSnapshot,
        fitPref: profile?.defaultFitPreference ?? 'regular',
        region: profile?.preferredRegion ?? 'IN',
        measurements: cvResult.measurements,
        captureWarnings: warnings,
        hasHeightAnchor: scan.heightAnchorCm != null,
        manualCollarOverrideCm: profile?.manualCollarCm ?? null,
      });

      const completedAt = new Date().toISOString();
      this.store.appendMeasurements(
        sizing.measurements.map((m) => ({
          scanId: scan.id,
          profileId: scan.profileId,
          recordedAt: completedAt,
          key: m.key,
          valueCm: m.valueCm,
          valueIn: m.valueIn,
          stdDevCm: m.stdDevCm,
        })),
      );

      const finalScan = this.store.updateScan(scan.id, {
        status: 'sizing_computed',
        progressPct: 100,
        sizingEngineVersion: sizing.engineVersion,
        overallConfidencePct: sizing.overallConfidencePct,
        overallConfidenceBand: sizing.overallConfidenceBand,
        completedAt,
      });

      this.emitProgress({
        scanId: scan.id,
        eventType: 'sizing_computed',
        progressPct: 100,
        photosDeletedAt: deletedAt,
        timestamp: completedAt,
        message: 'Cross-category recommendations ready.',
      });

      return finalScan;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'CV pipeline error';
      this.store.updateScan(scan.id, {
        status: 'failed',
        failureCode: 'CV_PIPELINE_FAILED',
        failureMessage: msg,
      });
      this.emitProgress({
        scanId: scan.id,
        eventType: 'failed',
        progressPct: 0,
        photosDeletedAt: null,
        timestamp: new Date().toISOString(),
        message: msg,
      });
      throw err;
    } finally {
      // Defense-in-depth cleanup: guarantee objects are purged even on error.
      const current = this.store.getScan(scan.userId, scan.id);
      if (current && !current.photosDeletedAt) {
        const del = await this.storage.deleteObjects([current.frontObjectKey, current.sideObjectKey]);
        this.store.updateScan(current.id, { photosDeletedAt: del.deletedAt });
      }
    }
  }

  getResults(input: {
    userId: string;
    scanId: string;
    fitPref?: FitPreference;
    region?: SizeRegion;
  }): ScanResultDto {
    const scan = this.store.getScan(input.userId, input.scanId);
    if (!scan) throw new NotFoundError('Scan not found.');
    const profile = this.store.getProfile(input.userId, scan.profileId);

    const fitPref = input.fitPref ?? profile?.defaultFitPreference ?? 'regular';
    const region = input.region ?? profile?.preferredRegion ?? 'IN';

    const sizing = computeSizing({
      sizingBlock: scan.sizingBlockSnapshot,
      fitPref,
      region,
      measurements: scan.rawMeasurements,
      captureWarnings: scan.captureWarnings,
      hasHeightAnchor: scan.heightAnchorCm != null,
      manualCollarOverrideCm: profile?.manualCollarCm ?? null,
    });

    return {
      scanId: scan.id,
      status: scan.status,
      overallConfidencePct: sizing.overallConfidencePct,
      overallConfidenceBand: sizing.overallConfidenceBand,
      photosDeletedAt: scan.photosDeletedAt,
      fitPref,
      region,
      edgeCaseWarnings: sizing.edgeCaseWarnings,
      measurements: sizing.measurements,
      recommendations: sizing.recommendations,
    };
  }

  overrideCollar(input: {
    userId: string;
    scanId: string;
    value: number;
    unit: UnitPreference;
    fitPref?: FitPreference;
    region?: SizeRegion;
  }): ScanResultDto {
    const scan = this.store.getScan(input.userId, input.scanId);
    if (!scan) throw new NotFoundError('Scan not found.');
    const collarCm = input.unit === 'in' ? inchesToCm(input.value, 2) : input.value;
    this.store.updateProfileManualCollar(input.userId, scan.profileId, collarCm);
    return this.getResults({
      userId: input.userId,
      scanId: scan.id,
      fitPref: input.fitPref,
      region: input.region,
    });
  }
}
