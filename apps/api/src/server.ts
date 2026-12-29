import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { pathToFileURL } from 'node:url';
import cors from '@fastify/cors';
import { z } from 'zod';
import { loadConfig } from './config/env.ts';
import { AuthError, AuthSubscriptionService } from './services/auth.ts';
import { HttpCVClient } from './services/cvClient.ts';
import {
  ConsentRequiredError,
  NotFoundError,
  ScanPipelineService,
} from './services/pipeline.ts';
import { SignedObjectStorageAdapter } from './services/storage.ts';
import { InMemoryTailorLensStore } from './services/store.ts';
import type { ProgressNotification } from './domain/types.ts';
import {
  ATHLETIC_BOTTOMS_CHARTS,
  GARMENT_CATEGORIES,
  JEANS_WAIST_CHARTS,
  TOPS_CHARTS,
} from '../../../packages/sizing-engine/src/charts.ts';
import type { MeasurementKey, SizeRegion, SizingBlock } from '../../../packages/sizing-engine/src/types.ts';

const consentSchema = z.object({
  policyVersion: z.string().min(1),
  accepted: z.literal(true),
  retentionTtlMinutes: z.number().int().min(1).max(60).default(15),
  appVersion: z.string().optional(),
});

const createProfileSchema = z.object({
  displayName: z.string().min(1).max(80),
  relationship: z.enum(['self', 'partner', 'child', 'parent', 'other']).default('self'),
  sizingBlock: z.enum(['male', 'female']),
  preferredUnit: z.enum(['in', 'cm']).default('in'),
  preferredRegion: z.enum(['ALPHA', 'IN', 'US', 'UK', 'EU']).default('IN'),
  defaultFitPreference: z.enum(['slim', 'regular', 'relaxed']).default('regular'),
  heightAnchorCm: z.number().min(80).max(250).nullable().optional(),
  weightAnchorKg: z.number().min(15).max(300).nullable().optional(),
});

const createScanSchema = z.object({
  profileId: z.string().min(1),
  consentId: z.string().min(1),
  heightAnchorCm: z.number().min(80).max(250).nullable().optional(),
  weightAnchorKg: z.number().min(15).max(300).nullable().optional(),
});

const completeScanSchema = z
  .object({
    captureWarnings: z
      .array(
        z.enum([
          'baggy_clothing',
          'dim_light',
          'motion_blur',
          'partial_framing',
          'missing_height_anchor',
        ]),
      )
      .optional(),
    frontImageBase64: z.string().nullable().optional(),
    sideImageBase64: z.string().nullable().optional(),
    sync: z.boolean().optional(),
    fitPref: z.enum(['slim', 'regular', 'relaxed']).optional(),
    region: z.enum(['ALPHA', 'IN', 'US', 'UK', 'EU']).optional(),
  })
  .optional();

const collarOverrideSchema = z.object({
  value: z.number().positive(),
  unit: z.enum(['in', 'cm']),
  fitPref: z.enum(['slim', 'regular', 'relaxed']).optional(),
  region: z.enum(['ALPHA', 'IN', 'US', 'UK', 'EU']).optional(),
});

const signupSchema = z.object({
  fullName: z.string().min(1).max(80),
  email: z.string().email().nullable().optional(),
  phoneNumber: z.string().min(6).max(20).nullable().optional(),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(1),
});

const googleLoginSchema = z.object({
  email: z.string().email(),
  fullName: z.string().max(80).optional(),
  avatarUrl: z.string().nullable().optional(),
});

const updateMeSchema = z.object({
  fullName: z.string().min(1).max(80).optional(),
  email: z.string().email().nullable().optional(),
  phoneNumber: z.string().min(6).max(20).nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
});

const activatePlanSchema = z.object({
  planId: z.enum(['monthly', 'half_yearly', 'yearly']),
});

function extractBearerToken(req: FastifyRequest): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function resolveUserId(req: FastifyRequest, authService: AuthSubscriptionService): string {
  const bearer = extractBearerToken(req);
  const tokenUser = authService.getUserIdFromToken(bearer);
  if (tokenUser) return tokenUser;
  const header = req.headers['x-user-id'];
  if (typeof header === 'string' && header.trim().length > 0) {
    return header.trim();
  }
  return 'demo-user-001';
}

export async function buildApp() {
  const config = loadConfig();
  const authService = new AuthSubscriptionService();
  const store = new InMemoryTailorLensStore();
  const storage = new SignedObjectStorageAdapter(config);
  const cvClient = new HttpCVClient(config);
  const pipeline = new ScanPipelineService({ config, store, storage, cvClient });

  const app = Fastify({ logger: true, bodyLimit: 12 * 1024 * 1024 });
  await app.register(cors, { origin: true });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AuthError) {
      return reply.status(err.statusCode).send({ code: err.code, message: err.message });
    }
    if (err instanceof ConsentRequiredError) {
      return reply.status(403).send({ code: err.code, message: err.message });
    }
    if (err instanceof NotFoundError) {
      return reply.status(404).send({ code: err.code, message: err.message });
    }
    if (err instanceof z.ZodError) {
      return reply.status(400).send({ code: 'VALIDATION_ERROR', issues: err.issues });
    }
    app.log.error(err);
    return reply.status(500).send({ code: 'INTERNAL_ERROR', message: 'Unexpected server error.' });
  });

  app.get('/health', async () => ({
    status: 'ok',
    service: 'tailorlens-api',
    cvWorkerUrl: config.cvWorkerUrl,
  }));

  // --- Auth & Account Profile ---
  app.post('/v1/auth/signup', async (req, reply) => {
    const body = signupSchema.parse(req.body);
    return reply.status(201).send(authService.signup(body));
  });

  app.post('/v1/auth/login', async (req) => {
    const body = loginSchema.parse(req.body);
    return authService.login(body);
  });

  app.post('/v1/auth/google', async (req) => {
    const body = googleLoginSchema.parse(req.body);
    return authService.loginWithGoogle(body);
  });

  app.get('/v1/auth/me', async (req, reply) => {
    const user = authService.getMe(resolveUserId(req, authService));
    if (!user) return reply.status(401).send({ code: 'UNAUTHORIZED', message: 'Sign in required.' });
    return user;
  });

  app.patch('/v1/auth/me', async (req) => {
    const body = updateMeSchema.parse(req.body);
    return authService.updateProfile(resolveUserId(req, authService), body);
  });

  // --- Subscriptions (All plans free during launch) ---
  app.get('/v1/subscriptions/plans', async () => ({
    currency: 'INR',
    allPlansFreeForLaunch: true,
    plans: authService.listPlans(),
  }));

  app.post('/v1/subscriptions/activate', async (req) => {
    const body = activatePlanSchema.parse(req.body);
    return authService.activatePlan(resolveUserId(req, authService), body.planId);
  });

  // --- Consents ---
  app.post('/v1/consents/biometric', async (req, reply) => {
    const body = consentSchema.parse(req.body);
    const consent = store.createConsent({
      userId: resolveUserId(req, authService),
      policyVersion: body.policyVersion,
      retentionTtlMinutes: body.retentionTtlMinutes,
      appVersion: body.appVersion,
    });
    return reply.status(201).send(consent);
  });

  app.post('/v1/consents/:consentId/revoke', async (req, reply) => {
    const { consentId } = req.params as { consentId: string };
    const result = store.revokeConsentAndErase(resolveUserId(req, authService), consentId);
    if (!result) throw new NotFoundError('Consent record not found.');
    return reply.send({ consentId, revoked: true, ...result });
  });

  // --- Profiles & Drift History ---
  app.get('/v1/profiles', async (req) => store.listProfiles(resolveUserId(req, authService)));

  app.post('/v1/profiles', async (req, reply) => {
    const body = createProfileSchema.parse(req.body);
    const profile = store.createProfile({
      userId: resolveUserId(req, authService),
      displayName: body.displayName,
      relationship: body.relationship,
      sizingBlock: body.sizingBlock,
      preferredUnit: body.preferredUnit,
      preferredRegion: body.preferredRegion,
      defaultFitPreference: body.defaultFitPreference,
      heightAnchorCm: body.heightAnchorCm ?? null,
      weightAnchorKg: body.weightAnchorKg ?? null,
    });
    return reply.status(201).send(profile);
  });

  app.get('/v1/profiles/:profileId/history', async (req) => {
    const { profileId } = req.params as { profileId: string };
    const query = req.query as { key?: MeasurementKey; limit?: string };
    const points = store.getHistory(
      resolveUserId(req, authService),
      profileId,
      query.key,
      Math.min(50, Number(query.limit ?? 12)),
    );
    return { profileId, points };
  });

  // --- Scans & Async Event Pipeline ---
  app.post('/v1/scans', async (req, reply) => {
    const body = createScanSchema.parse(req.body);
    const created = pipeline.createScanWithSlots({
      userId: resolveUserId(req, authService),
      profileId: body.profileId,
      consentId: body.consentId,
      heightAnchorCm: body.heightAnchorCm,
      weightAnchorKg: body.weightAnchorKg,
    });
    return reply.status(201).send({
      scanId: created.scan.id,
      status: created.scan.status,
      front: created.front,
      side: created.side,
    });
  });

  app.post('/v1/scans/:scanId/complete', async (req, reply) => {
    const { scanId } = req.params as { scanId: string };
    const body = completeScanSchema.parse(req.body);
    const userId = resolveUserId(req, authService);

    // Fast single-roundtrip path used by mobile app for instant UX.
    if (body?.sync) {
      await pipeline.runPipelineAfterUpload({
        userId,
        scanId,
        captureWarnings: body.captureWarnings,
        frontImageBase64: body.frontImageBase64,
        sideImageBase64: body.sideImageBase64,
      });
      return reply.status(200).send(
        pipeline.getResults({
          userId,
          scanId,
          fitPref: body.fitPref,
          region: body.region,
        }),
      );
    }

    // Async background path (BullMQ queue consumer in production).
    setImmediate(() => {
      pipeline
        .runPipelineAfterUpload({
          userId,
          scanId,
          captureWarnings: body?.captureWarnings,
          frontImageBase64: body?.frontImageBase64,
          sideImageBase64: body?.sideImageBase64,
        })
        .catch((err) => app.log.error({ err, scanId }, 'Scan pipeline failed'));
    });

    return reply.status(202).send({
      scanId,
      status: 'photo_uploaded',
      progressPct: 10,
      photosDeletedAt: null,
    });
  });

  // --- Live Progress Stream (SSE) ---
  app.get('/v1/scans/:scanId/events', async (req, reply: FastifyReply) => {
    const { scanId } = req.params as { scanId: string };
    const scan = store.getScan(resolveUserId(req, authService), scanId);
    if (!scan) throw new NotFoundError('Scan not found.');

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    const send = (evt: ProgressNotification) => {
      reply.raw.write(`event: ${evt.eventType}\ndata: ${JSON.stringify(evt)}\n\n`);
      if (evt.eventType === 'sizing_computed' || evt.eventType === 'failed') {
        reply.raw.end();
      }
    };

    // Emit current snapshot immediately so late subscribers see completed state.
    send({
      scanId: scan.id,
      eventType: scan.status,
      progressPct: scan.progressPct,
      photosDeletedAt: scan.photosDeletedAt,
      timestamp: new Date().toISOString(),
      message: `Current scan status: ${scan.status}`,
    });

    if (scan.status === 'sizing_computed' || scan.status === 'failed') {
      return reply;
    }

    const channel = `scan:${scanId}`;
    pipeline.events.on(channel, send);
    req.raw.on('close', () => {
      pipeline.events.off(channel, send);
    });
    return reply;
  });

  // --- Sizing Results & Collar Override ---
  app.get('/v1/scans/:scanId/results', async (req) => {
    const { scanId } = req.params as { scanId: string };
    const query = req.query as {
      fitPref?: 'slim' | 'regular' | 'relaxed';
      region?: SizeRegion;
    };
    return pipeline.getResults({
      userId: resolveUserId(req, authService),
      scanId,
      fitPref: query.fitPref,
      region: query.region,
    });
  });

  app.patch('/v1/scans/:scanId/collar-override', async (req) => {
    const { scanId } = req.params as { scanId: string };
    const body = collarOverrideSchema.parse(req.body);
    return pipeline.overrideCollar({
      userId: resolveUserId(req, authService),
      scanId,
      value: body.value,
      unit: body.unit,
      fitPref: body.fitPref,
      region: body.region,
    });
  });

  // --- Canonical Size Charts ---
  app.get('/v1/size-charts', async (req) => {
    const query = req.query as { sizingBlock?: SizingBlock };
    const block: SizingBlock = query.sizingBlock === 'female' ? 'female' : 'male';
    return {
      chartVersion: '2026.1',
      sizingBlock: block,
      categories: GARMENT_CATEGORIES,
      tops: TOPS_CHARTS[block],
      athleticBottoms: ATHLETIC_BOTTOMS_CHARTS[block],
      jeansWaist: JEANS_WAIST_CHARTS[block],
    };
  });

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const app = await buildApp();
  await app.listen({ port: config.port, host: config.host });
}
