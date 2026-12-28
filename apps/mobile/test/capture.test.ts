import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateFrameQuality } from '../src/features/capture/frameChecks.ts';
import { captureReducer, initialCaptureState } from '../src/features/capture/machine.ts';

const MOCK_FRAME = {
  uri: 'file:///tmp/frame.jpg',
  width: 1080,
  height: 1440,
  capturedAt: '2026-12-28T09:00:00Z',
  exifStripped: true,
};

describe('Guided capture state machine & frame checks', () => {
  it('transitions front -> side -> review -> uploading -> submitted', () => {
    let s = initialCaptureState;
    s = captureReducer(s, { type: 'CAPTURE_FRONT', frame: MOCK_FRAME });
    assert.equal(s.step, 'side_align');
    s = captureReducer(s, { type: 'CAPTURE_SIDE', frame: MOCK_FRAME, warnings: ['baggy_clothing'] });
    assert.equal(s.step, 'review');
    assert.deepEqual(s.warnings, ['baggy_clothing']);
    s = captureReducer(s, { type: 'BEGIN_UPLOAD' });
    assert.equal(s.step, 'uploading');
    s = captureReducer(s, { type: 'UPLOAD_SUCCESS' });
    assert.equal(s.step, 'submitted');
  });

  it('supports retaking a single frame without losing the other', () => {
    let s = initialCaptureState;
    s = captureReducer(s, { type: 'CAPTURE_FRONT', frame: MOCK_FRAME });
    s = captureReducer(s, { type: 'CAPTURE_SIDE', frame: MOCK_FRAME });
    s = captureReducer(s, { type: 'RETAKE_FRONT' });
    assert.equal(s.step, 'front_align');
    assert.equal(s.frontFrame, null);
    assert.ok(s.sideFrame);
    s = captureReducer(s, { type: 'CAPTURE_FRONT', frame: MOCK_FRAME });
    assert.equal(s.step, 'review');
  });

  it('blocks shutter on poor framing, blur, or lighting, but allows baggy-clothing warning', () => {
    const blocked = evaluateFrameQuality({
      meanLuminance: 0.12,
      blurVariance: 60,
      personHeightRatio: 0.4,
      bboxTopY: 0.2,
      bboxBottomY: 0.6,
      torsoToShoulderWidthRatio: 1.0,
    });
    assert.equal(blocked.canCapture, false);
    assert.ok(blocked.warnings.includes('dim_light'));
    assert.ok(blocked.warnings.includes('motion_blur'));
    assert.ok(blocked.warnings.includes('partial_framing'));

    const baggy = evaluateFrameQuality({
      meanLuminance: 0.55,
      blurVariance: 220,
      personHeightRatio: 0.78,
      bboxTopY: 0.08,
      bboxBottomY: 0.9,
      torsoToShoulderWidthRatio: 1.28,
    });
    assert.equal(baggy.canCapture, true);
    assert.equal(baggy.baggyClothingSuspected, true);
    assert.ok(baggy.warnings.includes('baggy_clothing'));
  });
});
