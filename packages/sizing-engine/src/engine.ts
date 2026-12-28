import {
  ATHLETIC_BOTTOMS_CHARTS,
  FIT_PREFERENCE_DELTA_CM,
  GARMENT_CATEGORIES,
  JEANS_WAIST_CHARTS,
  TOPS_CHARTS,
} from './charts.ts';
import type {
  ComputeSizingInput,
  ComputeSizingOutput,
  ConfidenceBand,
  GarmentRecommendation,
  MeasurementKey,
  NormalizedMeasurement,
  SizeBand,
} from './types.ts';
import { cmToInches, roundHalfInch, roundTo } from './units.ts';

export const SIZING_ENGINE_VERSION = '1.0.0';

export function confidenceBandFromPct(pct: number): ConfidenceBand {
  if (pct >= 85) return 'high';
  if (pct >= 70) return 'medium';
  return 'low';
}

function matchBand(
  valueCm: number,
  bands: readonly SizeBand[],
  betweenMarginCm: number,
): { primary: SizeBand; upperNeighbor: SizeBand | null } {
  const first = bands[0]!;
  if (valueCm <= first.minCm) {
    return { primary: first, upperNeighbor: null };
  }
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i]!;
    if (valueCm <= band.maxCm) {
      const next = i + 1 < bands.length ? bands[i + 1]! : null;
      const distToUpper = band.maxCm - valueCm;
      return {
        primary: band,
        upperNeighbor: next && distToUpper <= betweenMarginCm ? next : null,
      };
    }
  }
  return { primary: bands[bands.length - 1]!, upperNeighbor: null };
}

function collarAlpha(collarIn: number): string {
  if (collarIn <= 14.5) return 'S';
  if (collarIn <= 15.5) return 'M';
  if (collarIn <= 16.5) return 'L';
  if (collarIn <= 17.5) return 'XL';
  return 'XXL';
}

function recommendedShortsInseam(sizingBlock: 'male' | 'female', fitPref: 'slim' | 'regular' | 'relaxed'): number {
  if (sizingBlock === 'male') {
    if (fitPref === 'slim') return 7;
    if (fitPref === 'relaxed') return 9;
    return 8;
  }
  if (fitPref === 'slim') return 4;
  if (fitPref === 'relaxed') return 6;
  return 5;
}

/**
 * Deterministic cross-category sizing & fit-mapping engine.
 * Safe to execute on both the Fastify API (authoritative persist) and
 * React Native client (zero-latency fit toggle & manual collar preview).
 */
export function computeSizing(input: ComputeSizingInput): ComputeSizingOutput {
  const warnings = new Set(input.captureWarnings ?? []);
  if (input.hasHeightAnchor === false) {
    warnings.add('missing_height_anchor');
  }

  // Normalize all measurements into dual canonical units (cm + in).
  const byKey = new Map<MeasurementKey, NormalizedMeasurement>();
  const normalized: NormalizedMeasurement[] = input.measurements.map((m) => {
    const isManualCollar = m.key === 'neck_collar' && input.manualCollarOverrideCm != null;
    const rawCm = isManualCollar ? input.manualCollarOverrideCm! : m.valueCm;
    const stdDevCm = isManualCollar ? 0.2 : m.stdDevCm;
    const confPct = isManualCollar ? 99 : Math.max(0, Math.min(100, m.confidencePct));
    const entry: NormalizedMeasurement = {
      key: m.key,
      valueCm: roundTo(rawCm, 1),
      valueIn: cmToInches(rawCm, 1),
      stdDevCm: roundTo(stdDevCm, 1),
      stdDevIn: cmToInches(stdDevCm, 1),
      confidencePct: roundTo(confPct, 1),
      confidenceBand: confidenceBandFromPct(confPct),
      source: isManualCollar ? 'manual_override' : (m.source ?? 'cv_estimate'),
    };
    byKey.set(entry.key, entry);
    return entry;
  });

  // Compute overall confidence score with capture-quality penalties.
  const baseMeanConf =
    normalized.length > 0
      ? normalized.reduce((acc, m) => acc + m.confidencePct, 0) / normalized.length
      : 0;
  let penalty = 0;
  if (warnings.has('missing_height_anchor')) penalty += 12;
  if (warnings.has('baggy_clothing')) penalty += 10;
  if (warnings.has('dim_light')) penalty += 5;
  if (warnings.has('motion_blur')) penalty += 8;
  if (warnings.has('partial_framing')) penalty += 14;

  const overallConfidencePct = roundTo(Math.max(35, Math.min(99, baseMeanConf - penalty)), 1);
  const overallConfidenceBand = confidenceBandFromPct(overallConfidencePct);

  const edgeCaseWarnings: string[] = [];
  const recommendations: GarmentRecommendation[] = [];

  for (const cat of GARMENT_CATEGORIES) {
    const primary = byKey.get(cat.primaryMetric);
    if (!primary) continue;

    const fitDeltaCm = FIT_PREFERENCE_DELTA_CM[input.fitPref][cat.group];
    const effectiveEaseCm = roundTo(cat.baseEaseCm + Math.max(0, fitDeltaCm * 0.65), 1);

    if (cat.id === 'collar_neck') {
      const targetCollarIn = roundHalfInch(cmToInches(primary.valueCm + fitDeltaCm, 2));
      const targetCollarCm = roundTo(targetCollarIn * 2.54, 1);
      const alpha = collarAlpha(targetCollarIn);
      const sizeLabel = input.region === 'EU' ? `${Math.round(targetCollarCm)} cm` : `${targetCollarIn.toFixed(1)}"`;
      recommendations.push({
        categoryId: cat.id,
        group: cat.group,
        displayName: cat.displayName,
        sizeLabel,
        alphaEquivalent: alpha,
        secondaryCandidate: null,
        isBetweenSizes: false,
        appliedEaseCm: cat.baseEaseCm,
        stretchClass: cat.stretchClass,
        source: primary.source,
        confidenceBand: primary.source === 'manual_override' ? 'high' : primary.confidenceBand,
        explanation:
          primary.source === 'manual_override'
            ? `Manual tape-measure override applied (${targetCollarIn.toFixed(1)}" / ${targetCollarCm.toFixed(1)} cm).`
            : `Estimated dress collar with two-finger ease (+${cat.baseEaseCm.toFixed(1)} cm).`,
        extras: {
          collarInches: targetCollarIn,
          collarCm: targetCollarCm,
        },
      });
      continue;
    }

    // Select canonical band chart + calculate effective matching value with ease & stretch deltas.
    // Rigid fabrics add full ease; high-stretch knits forgive part of the band shift.
    const stretchOffset = cat.stretchAllowanceCm * 0.25;
    const effectiveValueCm = primary.valueCm + cat.baseEaseCm + fitDeltaCm - stretchOffset;

    const chart =
      cat.group === 'tops'
        ? TOPS_CHARTS[input.sizingBlock]
        : cat.id === 'jeans_trousers'
          ? JEANS_WAIST_CHARTS[input.sizingBlock]
          : ATHLETIC_BOTTOMS_CHARTS[input.sizingBlock];

    const match = matchBand(effectiveValueCm, chart, cat.betweenSizeMarginCm);
    const isBetween = match.upperNeighbor !== null;
    const secondaryCandidate = match.upperNeighbor
      ? match.upperNeighbor.regions[input.region]
      : null;

    let sizeLabel = match.primary.regions[input.region];
    const extras: GarmentRecommendation['extras'] = {};

    if (cat.id === 'jeans_trousers') {
      const inseam = byKey.get('inseam');
      if (inseam) {
        const inseamIn = Math.round(inseam.valueIn);
        extras.inseamIn = inseamIn;
        if (input.region !== 'ALPHA') {
          sizeLabel = `${sizeLabel} × ${inseamIn}`;
        }
      }
    } else if (cat.id === 'shorts') {
      extras.recommendedShortsInseamIn = recommendedShortsInseam(input.sizingBlock, input.fitPref);
    }

    if (isBetween && secondaryCandidate) {
      edgeCaseWarnings.push(
        `Between ${match.primary.regions[input.region]} and ${secondaryCandidate} for ${cat.displayName} (${input.fitPref} fit).`,
      );
    }

    const explanationParts = [
      cat.note,
      `+${effectiveEaseCm.toFixed(1)} cm ease`,
    ];
    if (cat.stretchAllowanceCm > 0) {
      explanationParts.push(`${cat.stretchClass.replace('_', ' ')}`);
    }
    if (isBetween && secondaryCandidate) {
      explanationParts.push(`Close to ${secondaryCandidate} boundary`);
    }

    recommendations.push({
      categoryId: cat.id,
      group: cat.group,
      displayName: cat.displayName,
      sizeLabel,
      alphaEquivalent: match.primary.alpha,
      secondaryCandidate,
      isBetweenSizes: isBetween,
      appliedEaseCm: effectiveEaseCm,
      stretchClass: cat.stretchClass,
      source: primary.source,
      confidenceBand: overallConfidenceBand,
      explanation: explanationParts.join(' · '),
      ...(Object.keys(extras).length > 0 ? { extras } : {}),
    });
  }

  return {
    engineVersion: SIZING_ENGINE_VERSION,
    sizingBlock: input.sizingBlock,
    fitPref: input.fitPref,
    region: input.region,
    overallConfidencePct,
    overallConfidenceBand,
    measurements: normalized,
    recommendations,
    edgeCaseWarnings,
  };
}
