import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cmToInches, computeSizing, inchesToCm } from '../src/index.ts';

const MALE_SAMPLE = [
  { key: 'height' as const, valueCm: 178.0, stdDevCm: 0.5, confidencePct: 96 },
  { key: 'shoulder_width' as const, valueCm: 45.2, stdDevCm: 0.8, confidencePct: 92 },
  { key: 'chest_bust' as const, valueCm: 103.1, stdDevCm: 1.4, confidencePct: 91 },
  { key: 'waist' as const, valueCm: 85.4, stdDevCm: 1.3, confidencePct: 90 },
  { key: 'hip' as const, valueCm: 98.8, stdDevCm: 1.2, confidencePct: 92 },
  { key: 'sleeve' as const, valueCm: 62.6, stdDevCm: 0.9, confidencePct: 89 },
  { key: 'inseam' as const, valueCm: 79.5, stdDevCm: 1.0, confidencePct: 91 },
  { key: 'outseam' as const, valueCm: 104.2, stdDevCm: 1.1, confidencePct: 90 },
  { key: 'thigh' as const, valueCm: 57.6, stdDevCm: 0.9, confidencePct: 88 },
  { key: 'neck_collar' as const, valueCm: 39.4, stdDevCm: 0.5, confidencePct: 87 },
];

describe('TailorLens sizing-engine', () => {
  it('converts cm <-> inches accurately', () => {
    assert.equal(cmToInches(2.54), 1);
    assert.equal(inchesToCm(15.5), 39.4);
  });

  it('computes dual-unit metrics and all 9 categories', () => {
    const res = computeSizing({
      sizingBlock: 'male',
      fitPref: 'regular',
      region: 'IN',
      measurements: MALE_SAMPLE,
      hasHeightAnchor: true,
    });

    assert.equal(res.measurements.length, 10);
    assert.equal(res.recommendations.length, 9);
    assert.equal(res.overallConfidenceBand, 'high');

    const jeans = res.recommendations.find((r) => r.categoryId === 'jeans_trousers');
    assert.ok(jeans?.sizeLabel.includes('× 31'));

    const formal = res.recommendations.find((r) => r.categoryId === 'formal_shirt');
    const tshirt = res.recommendations.find((r) => r.categoryId === 'tshirt');
    assert.ok((formal?.appliedEaseCm ?? 0) > (tshirt?.appliedEaseCm ?? 0));
  });

  it('shifts top recommendations upward between slim and relaxed fits', () => {
    const slim = computeSizing({
      sizingBlock: 'male',
      fitPref: 'slim',
      region: 'ALPHA',
      measurements: MALE_SAMPLE,
    });
    const relaxed = computeSizing({
      sizingBlock: 'male',
      fitPref: 'relaxed',
      region: 'ALPHA',
      measurements: MALE_SAMPLE,
    });

    const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
    const slimHoodie = slim.recommendations.find((r) => r.categoryId === 'hoodie')!.alphaEquivalent;
    const relaxedHoodie = relaxed.recommendations.find((r) => r.categoryId === 'hoodie')!.alphaEquivalent;
    assert.ok(order.indexOf(relaxedHoodie) >= order.indexOf(slimHoodie));
  });

  it('applies manual collar override with high confidence', () => {
    const res = computeSizing({
      sizingBlock: 'male',
      fitPref: 'regular',
      region: 'US',
      measurements: MALE_SAMPLE,
      manualCollarOverrideCm: inchesToCm(16.5, 2),
    });

    const collar = res.recommendations.find((r) => r.categoryId === 'collar_neck')!;
    assert.equal(collar.source, 'manual_override');
    assert.equal(collar.confidenceBand, 'high');
    assert.equal(collar.sizeLabel, '16.5"');
  });

  it('penalizes confidence when baggy clothing and missing height anchor occur', () => {
    const res = computeSizing({
      sizingBlock: 'male',
      fitPref: 'regular',
      region: 'IN',
      measurements: MALE_SAMPLE,
      hasHeightAnchor: false,
      captureWarnings: ['baggy_clothing'],
    });

    assert.equal(res.overallConfidenceBand, 'low');
  });
});
