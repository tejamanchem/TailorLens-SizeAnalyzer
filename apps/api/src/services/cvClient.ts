import { createHash } from 'node:crypto';
import type { ApiConfig } from '../config/env.ts';
import type {
  CaptureWarning,
  ConfidenceBand,
  MeasurementKey,
  RawMetricInput,
  SizingBlock,
} from '../../../../packages/sizing-engine/src/types.ts';
import { confidenceBandFromPct } from '../../../../packages/sizing-engine/src/engine.ts';

export interface CVWorkerRequest {
  scanId: string;
  profileId: string;
  sizingBlock: SizingBlock;
  heightAnchorCm: number | null;
  weightAnchorKg: number | null;
  frontObjectKey: string;
  sideObjectKey: string;
  frontImageBase64?: string | null;
  sideImageBase64?: string | null;
  captureWarnings: CaptureWarning[];
}

export interface CVWorkerResponse {
  scanId: string;
  cvModelVersion: string;
  scaleSource: 'height_anchor' | 'population_prior';
  overallConfidencePct: number;
  overallConfidenceBand: ConfidenceBand;
  photosDeletedAt: string;
  exifStripped: boolean;
  measurements: RawMetricInput[];
}

export interface CVClient {
  analyze(request: CVWorkerRequest): Promise<CVWorkerResponse>;
}

function deterministicJitter(seed: string, span: number): number {
  const hash = createHash('sha256').update(seed).digest();
  const norm = (hash[0]! / 255) * 2 - 1;
  return Math.round(norm * span * 100) / 100;
}

/**
 * Mirrors services/cv-worker/src/cv_worker/pipeline/mock_estimator.py so tests
 * and offline dev runs succeed before booting the Python FastAPI server.
 */
export class LocalMockCVClient implements CVClient {
  async analyze(request: CVWorkerRequest): Promise<CVWorkerResponse> {
    const priorHeight = request.sizingBlock === 'male' ? 176 : 164;
    const heightCm = request.heightAnchorCm ?? priorHeight;
    const heightRatio = heightCm / priorHeight;
    const refWeight = (request.sizingBlock === 'male' ? 74 : 59) * heightRatio ** 2;
    const weightRatio =
      request.weightAnchorKg != null
        ? Math.max(0.86, Math.min(1.2, (request.weightAnchorKg / refWeight) ** 0.35))
        : 1.0;

    const warnings = new Set(request.captureWarnings);
    if (request.heightAnchorCm == null) warnings.add('missing_height_anchor');

    let baseConf = request.heightAnchorCm != null ? 92 : 80;
    if (warnings.has('baggy_clothing')) baseConf -= 9;
    if (warnings.has('dim_light')) baseConf -= 4;
    if (warnings.has('motion_blur')) baseConf -= 7;
    if (warnings.has('partial_framing')) baseConf -= 12;
    const overallConf = Math.round(Math.max(45, Math.min(97, baseConf)) * 10) / 10;
    const errScale = (request.heightAnchorCm != null ? 1.0 : 1.65) * (warnings.has('baggy_clothing') ? 1.45 : 1.0);

    // Hash the entire base64 content (never just JPEG header bytes!) so distinct images differ clearly.
    const hasher = createHash('sha256');
    if (request.frontImageBase64) hasher.update(request.frontImageBase64);
    if (request.sideImageBase64) hasher.update('|').update(request.sideImageBase64);
    if (!request.frontImageBase64 && !request.sideImageBase64) hasher.update(request.scanId);
    const hash = hasher.digest();

    const shapeRatio =
      request.frontImageBase64 || request.sideImageBase64
        ? weightRatio * (0.88 + (hash[5]! / 255) * 0.26)
        : weightRatio;
    const shoulderRatio = 0.94 + (hash[7]! / 255) * 0.14;
    const waistRatio = shapeRatio * (0.94 + (hash[9]! / 255) * 0.14);

    const bases: Array<[MeasurementKey, number, number, number]> =
      request.sizingBlock === 'male'
        ? [
            ['height', heightCm, 0.4, 96],
            ['shoulder_width', 44.8 * heightRatio * shoulderRatio, 0.9, 91],
            ['chest_bust', 101.6 * heightRatio * shapeRatio, 1.4, 90],
            ['waist', 84.2 * heightRatio * waistRatio, 1.4, 89],
            ['hip', 98.0 * heightRatio * shapeRatio, 1.2, 91],
            ['sleeve', 62.0 * heightRatio, 0.9, 89],
            ['inseam', 79.0 * heightRatio, 1.0, 91],
            ['outseam', 103.5 * heightRatio, 1.1, 90],
            ['thigh', 57.0 * heightRatio * shapeRatio, 1.0, 87],
            ['neck_collar', 39.1 * (0.88 + 0.12 * shapeRatio), 0.6, 86],
          ]
        : [
            ['height', heightCm, 0.4, 96],
            ['shoulder_width', 38.4 * heightRatio * shoulderRatio, 0.8, 91],
            ['chest_bust', 90.5 * heightRatio * shapeRatio, 1.3, 90],
            ['waist', 71.4 * heightRatio * waistRatio, 1.3, 89],
            ['hip', 95.8 * heightRatio * shapeRatio, 1.2, 91],
            ['sleeve', 57.0 * heightRatio, 0.8, 89],
            ['inseam', 74.8 * heightRatio, 0.9, 91],
            ['outseam', 98.5 * heightRatio, 1.0, 90],
            ['thigh', 53.8 * heightRatio * shapeRatio, 0.9, 87],
            ['neck_collar', 35.2 * (0.88 + 0.12 * shapeRatio), 0.6, 86],
          ];

    return {
      scanId: request.scanId,
      cvModelVersion: 'local-fallback-mock-0.1.0',
      scaleSource: request.heightAnchorCm != null ? 'height_anchor' : 'population_prior',
      overallConfidencePct: overallConf,
      overallConfidenceBand: confidenceBandFromPct(overallConf),
      photosDeletedAt: new Date().toISOString(),
      exifStripped: true,
      measurements: bases.map(([key, val, std, conf]) => ({
        key,
        valueCm: Math.round((val + (key === 'height' ? 0 : deterministicJitter(`${request.scanId}:${key}`, 0.7))) * 10) / 10,
        stdDevCm: Math.round(std * (key === 'height' ? 1 : errScale) * 100) / 100,
        confidencePct: Math.round(Math.max(45, Math.min(98, conf - (92 - baseConf) * 0.5)) * 10) / 10,
      })),
    };
  }
}

export class HttpCVClient implements CVClient {
  private readonly config: ApiConfig;
  private readonly fallback = new LocalMockCVClient();

  constructor(config: ApiConfig) {
    this.config = config;
  }

  async analyze(request: CVWorkerRequest): Promise<CVWorkerResponse> {
    try {
      const res = await fetch(`${this.config.cvWorkerUrl}/internal/v1/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-API-Key': this.config.cvInternalApiKey,
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`CV worker returned ${res.status}: ${text}`);
      }
      return (await res.json()) as CVWorkerResponse;
    } catch (err) {
      if (this.config.allowMockCvFallback) {
        return this.fallback.analyze(request);
      }
      throw err;
    }
  }
}
