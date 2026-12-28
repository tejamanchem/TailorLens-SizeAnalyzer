import { createHash, createHmac } from 'node:crypto';

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function getSigningKey(secretKey: string, dateStamp: string, region: string, service: string): Buffer {
  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

function encodeRfc3986Path(path: string): string {
  return path
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (c) =>
        `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/');
}

async function signedS3Request(params: {
  method: 'PUT' | 'GET' | 'DELETE';
  endpoint: string;
  bucket: string;
  key: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  body?: Buffer;
  contentType?: string;
}): Promise<Response> {
  const base = new URL(params.endpoint.replace(/\/+$/, ''));
  const basePath = base.pathname.replace(/\/+$/, '');
  const cleanKey = params.key.replace(/^\/+/, '');
  const objectPath = params.forcePathStyle
    ? `${basePath}/${params.bucket}/${cleanKey}`
    : `${basePath}/${cleanKey}`;
  const host = params.forcePathStyle ? base.host : `${params.bucket}.${base.host}`;
  const canonicalUri = encodeRfc3986Path(objectPath);

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payload = params.body ?? Buffer.alloc(0);
  const payloadHash = sha256Hex(payload);

  const headersToSign: Array<[string, string]> = [
    ['host', host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
  ];
  if (params.contentType) {
    headersToSign.push(['content-type', params.contentType]);
  }
  headersToSign.sort(([a], [b]) => a.localeCompare(b));

  const canonicalHeaders = headersToSign.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headersToSign.map(([k]) => k).join(';');
  const canonicalRequest = [
    params.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${params.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSigningKey(params.secretAccessKey, dateStamp, params.region, 's3');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  const authHeader =
    `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authHeader,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headers['Content-Type'] = params.contentType;
  }

  const targetUrl = `${base.protocol}//${host}${canonicalUri}`;
  return fetch(targetUrl, {
    method: params.method,
    headers,
    ...(params.body ? { body: new Uint8Array(params.body) } : {}),
    signal: AbortSignal.timeout(15_000),
  });
}

async function main() {
  const endpoint = process.env.S3_PUBLIC_BASE_URL;
  const bucket = process.env.S3_BUCKET;
  const region = process.env.S3_REGION ?? 'us-east-1';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE ?? 'true').toLowerCase() === 'true';

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    console.error(
      'Missing one or more required env vars: S3_PUBLIC_BASE_URL, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY',
    );
    process.exit(1);
  }

  // Minimal valid 1x1 JPEG-like magic header payload so MIME restriction (image/jpeg) passes cleanly.
  const payload = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
  const testKey = `scans/healthcheck/smoke-${Date.now()}.jpg`;
  const start = Date.now();
  const baseParams = { endpoint, bucket, key: testKey, region, accessKeyId, secretAccessKey, forcePathStyle };

  console.log(`Storage endpoint: ${new URL(endpoint).host} (bucket: ${bucket}, region: ${region})`);

  const putRes = await signedS3Request({
    ...baseParams,
    method: 'PUT',
    body: payload,
    contentType: 'image/jpeg',
  });
  if (!putRes.ok) {
    const body = await putRes.text();
    console.error(`PUT: FAIL (${putRes.status}) ${body}`);
    process.exit(1);
  }
  console.log(`PUT: PASS (${putRes.status})`);

  const getRes = await signedS3Request({ ...baseParams, method: 'GET' });
  const getBuf = getRes.ok ? Buffer.from(await getRes.arrayBuffer()) : Buffer.alloc(0);
  const getOk = getRes.ok && getBuf.equals(payload);
  console.log(`GET: ${getOk ? 'PASS' : `FAIL (${getRes.status})`}`);

  const delRes = await signedS3Request({ ...baseParams, method: 'DELETE' });
  console.log(`DELETE: ${delRes.ok ? 'PASS' : `FAIL (${delRes.status})`} (${delRes.status})`);
  console.log(`Elapsed: ${Date.now() - start} ms`);

  if (!getOk || !delRes.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Storage check failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
