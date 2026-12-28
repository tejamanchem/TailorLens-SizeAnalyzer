export interface ApiConfig {
  port: number;
  host: string;
  databaseUrl: string | null;
  databaseUrlUnpooled: string | null;
  redisUrl: string | null;
  neonAuthBaseUrl: string | null;
  neonAuthJwksUrl: string | null;
  cvWorkerUrl: string;
  cvInternalApiKey: string;
  s3Bucket: string;
  s3PublicBaseUrl: string;
  uploadUrlTtlSeconds: number;
  objectRetentionTtlMinutes: number;
  maxImageBytes: number;
  allowMockCvFallback: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL ?? null,
    databaseUrlUnpooled: env.DATABASE_URL_UNPOOLED ?? null,
    redisUrl: env.REDIS_URL ?? null,
    neonAuthBaseUrl: env.NEON_AUTH_BASE_URL ?? null,
    neonAuthJwksUrl: env.NEON_AUTH_JWKS_URL ?? null,
    cvWorkerUrl: (env.CV_WORKER_URL ?? 'http://localhost:8000').replace(/\/+$/, ''),
    cvInternalApiKey: env.CV_INTERNAL_API_KEY ?? 'dev-internal-hmac-secret',
    s3Bucket: env.S3_BUCKET ?? 'tailorlens-scans-dev',
    s3PublicBaseUrl: (env.S3_PUBLIC_BASE_URL ?? 'http://localhost:9000').replace(/\/+$/, ''),
    uploadUrlTtlSeconds: Number(env.UPLOAD_URL_TTL_SECONDS ?? 300), // 5 min max
    objectRetentionTtlMinutes: Number(env.OBJECT_RETENTION_TTL_MINUTES ?? 15),
    maxImageBytes: Number(env.MAX_IMAGE_BYTES ?? 10 * 1024 * 1024),
    allowMockCvFallback: (env.ALLOW_MOCK_CV_FALLBACK ?? 'true').toLowerCase() === 'true',
  };
}
