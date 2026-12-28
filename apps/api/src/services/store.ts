import { randomUUID } from 'node:crypto';
import type {
  AuditLogRecord,
  ConsentRecord,
  MeasurementHistoryPoint,
  ProfileRecord,
  ScanRecord,
} from '../domain/types.ts';
import type { MeasurementKey } from '../../../../packages/sizing-engine/src/types.ts';

/**
 * In-memory repository mirroring packages/db/migrations/001_initial_schema.sql.
 * Enforces:
 *   - Explicit ownership boundaries per userId
 *   - Active biometric consent checks
 *   - Append-only audit logs
 *   - Right-to-erasure cascade on consent revocation
 */
export class InMemoryTailorLensStore {
  private readonly consents = new Map<string, ConsentRecord>();
  private readonly profiles = new Map<string, ProfileRecord>();
  private readonly scans = new Map<string, ScanRecord>();
  private readonly history: MeasurementHistoryPoint[] = [];
  private readonly audits: AuditLogRecord[] = [];

  createConsent(input: {
    userId: string;
    policyVersion: string;
    retentionTtlMinutes: number;
    appVersion?: string;
  }): ConsentRecord {
    const record: ConsentRecord = {
      id: randomUUID(),
      userId: input.userId,
      policyVersion: input.policyVersion,
      consentScope: 'temporary_pose_and_mesh_extraction',
      grantedAt: new Date().toISOString(),
      revokedAt: null,
      retentionTtlMinutes: input.retentionTtlMinutes,
      appVersion: input.appVersion ?? null,
    };
    this.consents.set(record.id, record);
    this.appendAudit({
      actorType: 'user',
      actorId: input.userId,
      userId: input.userId,
      action: 'consent.granted',
      resourceType: 'biometric_consent',
      resourceId: record.id,
      metadata: { policyVersion: record.policyVersion, retentionTtlMinutes: record.retentionTtlMinutes },
    });
    return record;
  }

  getActiveConsent(userId: string, consentId: string): ConsentRecord | null {
    const consent = this.consents.get(consentId);
    if (!consent || consent.userId !== userId || consent.revokedAt !== null) return null;
    return consent;
  }

  revokeConsentAndErase(userId: string, consentId: string): { deletedProfiles: number; deletedScans: number } | null {
    const consent = this.consents.get(consentId);
    if (!consent || consent.userId !== userId) return null;
    consent.revokedAt = new Date().toISOString();

    let deletedScans = 0;
    for (const [scanId, scan] of this.scans.entries()) {
      if (scan.userId === userId && scan.consentId === consentId) {
        this.scans.delete(scanId);
        deletedScans += 1;
      }
    }

    const retainedScanIds = new Set(this.scans.keys());
    for (let i = this.history.length - 1; i >= 0; i--) {
      const point = this.history[i]!;
      if (!retainedScanIds.has(point.scanId)) {
        this.history.splice(i, 1);
      }
    }

    let deletedProfiles = 0;
    const stillActiveScans = Array.from(this.scans.values()).filter((s) => s.userId === userId);
    const hasRemainingConsent = Array.from(this.consents.values()).some(
      (c) => c.userId === userId && c.revokedAt === null,
    );
    if (!hasRemainingConsent && stillActiveScans.length === 0) {
      for (const [pid, prof] of this.profiles.entries()) {
        if (prof.userId === userId) {
          this.profiles.delete(pid);
          deletedProfiles += 1;
        }
      }
    }

    this.appendAudit({
      actorType: 'user',
      actorId: userId,
      userId,
      action: 'consent.revoked',
      resourceType: 'biometric_consent',
      resourceId: consentId,
      metadata: { deletedScans, deletedProfiles },
    });

    return { deletedProfiles, deletedScans };
  }

  createProfile(input: Omit<ProfileRecord, 'id' | 'createdAt' | 'manualCollarCm'>): ProfileRecord {
    const profile: ProfileRecord = {
      ...input,
      id: randomUUID(),
      manualCollarCm: null,
      createdAt: new Date().toISOString(),
    };
    this.profiles.set(profile.id, profile);
    return profile;
  }

  listProfiles(userId: string): ProfileRecord[] {
    return Array.from(this.profiles.values()).filter((p) => p.userId === userId);
  }

  getProfile(userId: string, profileId: string): ProfileRecord | null {
    const profile = this.profiles.get(profileId);
    if (!profile || profile.userId !== userId) return null;
    return profile;
  }

  updateProfileManualCollar(userId: string, profileId: string, collarCm: number): ProfileRecord | null {
    const profile = this.getProfile(userId, profileId);
    if (!profile) return null;
    profile.manualCollarCm = collarCm;
    this.appendAudit({
      actorType: 'user',
      actorId: userId,
      userId,
      action: 'collar.overridden',
      resourceType: 'profile',
      resourceId: profileId,
      metadata: { collarCm },
    });
    return profile;
  }

  createScan(scan: ScanRecord): ScanRecord {
    this.scans.set(scan.id, scan);
    return scan;
  }

  getScan(userId: string, scanId: string): ScanRecord | null {
    const scan = this.scans.get(scanId);
    if (!scan || scan.userId !== userId) return null;
    return scan;
  }

  updateScan(scanId: string, patch: Partial<ScanRecord>): ScanRecord {
    const existing = this.scans.get(scanId);
    if (!existing) throw new Error(`Scan ${scanId} not found`);
    const updated: ScanRecord = { ...existing, ...patch };
    this.scans.set(scanId, updated);
    return updated;
  }

  appendMeasurements(points: MeasurementHistoryPoint[]): void {
    this.history.push(...points);
  }

  getHistory(
    userId: string,
    profileId: string,
    key?: MeasurementKey,
    limit = 12,
  ): MeasurementHistoryPoint[] {
    const profile = this.getProfile(userId, profileId);
    if (!profile) return [];
    return this.history
      .filter((p) => p.profileId === profileId && (!key || p.key === key))
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, limit);
  }

  appendAudit(input: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord {
    const rec: AuditLogRecord = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.audits.push(Object.freeze(rec));
    return rec;
  }

  listAuditsForUser(userId: string): readonly AuditLogRecord[] {
    return this.audits.filter((a) => a.userId === userId);
  }
}
