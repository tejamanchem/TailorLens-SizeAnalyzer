import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadConfig } from '../src/config/env.ts';
import { LocalMockCVClient } from '../src/services/cvClient.ts';
import { ConsentRequiredError, ScanPipelineService } from '../src/services/pipeline.ts';
import { SignedObjectStorageAdapter } from '../src/services/storage.ts';
import { InMemoryTailorLensStore } from '../src/services/store.ts';

function setup() {
  const config = loadConfig({ PORT: '3000', ALLOW_MOCK_CV_FALLBACK: 'true' });
  const store = new InMemoryTailorLensStore();
  const storage = new SignedObjectStorageAdapter(config);
  const cvClient = new LocalMockCVClient();
  const pipeline = new ScanPipelineService({ config, store, storage, cvClient });
  return { store, storage, pipeline };
}

describe('TailorLens end-to-end API pipeline', () => {
  it('blocks scan creation without active biometric consent', () => {
    const { store, pipeline } = setup();
    const profile = store.createProfile({
      userId: 'u1',
      displayName: 'Arjun',
      relationship: 'self',
      sizingBlock: 'male',
      preferredUnit: 'in',
      preferredRegion: 'IN',
      defaultFitPreference: 'regular',
      heightAnchorCm: 178,
      weightAnchorKg: 76,
    });

    assert.throws(
      () =>
        pipeline.createScanWithSlots({
          userId: 'u1',
          profileId: profile.id,
          consentId: 'missing-consent',
        }),
      ConsentRequiredError,
    );
  });

  it('runs full consent -> signed PUT -> CV -> auto-delete -> sizing -> override -> revoke flow', async () => {
    const { store, storage, pipeline } = setup();
    const userId = 'u-e2e';

    const consent = store.createConsent({
      userId,
      policyVersion: '2026-12-v1',
      retentionTtlMinutes: 15,
    });
    const profile = store.createProfile({
      userId,
      displayName: 'Arjun',
      relationship: 'self',
      sizingBlock: 'male',
      preferredUnit: 'in',
      preferredRegion: 'IN',
      defaultFitPreference: 'regular',
      heightAnchorCm: 178,
      weightAnchorKg: 76,
    });

    const { scan, front, side } = pipeline.createScanWithSlots({
      userId,
      profileId: profile.id,
      consentId: consent.id,
    });
    assert.ok(front.uploadUrl.includes('X-Signature='));
    assert.ok(side.uploadUrl.includes('X-Signature='));

    const seenEvents: string[] = [];
    pipeline.events.on(`scan:${scan.id}`, (e) => seenEvents.push(e.eventType));

    const completed = await pipeline.runPipelineAfterUpload({
      userId,
      scanId: scan.id,
      captureWarnings: [],
    });

    assert.equal(completed.status, 'sizing_computed');
    assert.equal(completed.progressPct, 100);
    assert.ok(completed.photosDeletedAt);
    assert.equal(storage.isDeleted(front.objectKey), true);
    assert.equal(storage.isDeleted(side.objectKey), true);
    assert.deepEqual(seenEvents, [
      'photo_uploaded',
      'pose_extracted',
      'mesh_fitted',
      'sizing_computed',
    ]);

    // Verify audit log recorded consent + photo deletion
    const actions = store.listAuditsForUser(userId).map((a) => a.action);
    assert.ok(actions.includes('consent.granted'));
    assert.ok(actions.includes('photo.deleted'));

    // Verify results + manual collar override
    const baseResults = pipeline.getResults({ userId, scanId: scan.id, fitPref: 'regular', region: 'IN' });
    assert.equal(baseResults.recommendations.length, 9);
    assert.equal(baseResults.overallConfidenceBand, 'high');

    const overridden = pipeline.overrideCollar({
      userId,
      scanId: scan.id,
      value: 16.5,
      unit: 'in',
    });
    const collar = overridden.recommendations.find((r) => r.categoryId === 'collar_neck')!;
    assert.equal(collar.source, 'manual_override');
    assert.equal(collar.sizeLabel, '16.5"');

    // Verify drift history saved
    const waistHistory = store.getHistory(userId, profile.id, 'waist');
    assert.equal(waistHistory.length, 1);

    // Revoke consent and verify erasure
    const erasure = store.revokeConsentAndErase(userId, consent.id);
    assert.equal(erasure?.deletedScans, 1);
    assert.equal(erasure?.deletedProfiles, 1);
    assert.equal(store.getScan(userId, scan.id), null);
  });
});
