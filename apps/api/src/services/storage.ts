import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { ApiConfig } from '../config/env.ts';

export interface PresignedUploadSlot {
  objectKey: string;
  uploadUrl: string;
  expiresAt: string;
  maxBytes: number;
  requiredHeaders: Record<string, string>;
}

export interface ObjectStorageAdapter {
  createUploadSlot(params: {
    userId: string;
    scanId: string;
    side: 'front' | 'side';
  }): PresignedUploadSlot;
  deleteObjects(objectKeys: string[]): Promise<{ deletedAt: string; deletedCount: number }>;
}

/**
 * Generates short-lived HMAC-signed S3/MinIO-style PUT URLs.
 * Swap internals with `@aws-sdk/s3-request-presigner` (`PutObjectCommand` +
 * `DeleteObjectsCommand`) when targeting production AWS S3 or GCS.
 */
export class SignedObjectStorageAdapter implements ObjectStorageAdapter {
  private readonly config: ApiConfig;
  private readonly deletedKeys = new Set<string>();

  constructor(config: ApiConfig) {
    this.config = config;
  }

  createUploadSlot(params: {
    userId: string;
    scanId: string;
    side: 'front' | 'side';
  }): PresignedUploadSlot {
    const userHash = createHash('sha256').update(params.userId).digest('hex').slice(0, 12);
    const objectKey = `scans/${userHash}/${params.scanId}/${params.side}-${randomUUID()}.jpg`;
    const expiresAtDate = new Date(Date.now() + this.config.uploadUrlTtlSeconds * 1000);
    const expiresUnix = Math.floor(expiresAtDate.getTime() / 1000);

    const canonical = `PUT\n/${this.config.s3Bucket}/${objectKey}\n${expiresUnix}`;
    const signature = createHmac('sha256', this.config.cvInternalApiKey)
      .update(canonical)
      .digest('hex')
      .slice(0, 32);

    const uploadUrl =
      `${this.config.s3PublicBaseUrl}/${this.config.s3Bucket}/${objectKey}` +
      `?X-Expires=${expiresUnix}&X-Signature=${signature}`;

    return {
      objectKey,
      uploadUrl,
      expiresAt: expiresAtDate.toISOString(),
      maxBytes: this.config.maxImageBytes,
      requiredHeaders: {
        'Content-Type': 'image/jpeg',
        'x-amz-server-side-encryption': 'AES256',
      },
    };
  }

  async deleteObjects(objectKeys: string[]): Promise<{ deletedAt: string; deletedCount: number }> {
    const valid = objectKeys.filter(Boolean);
    for (const key of valid) {
      this.deletedKeys.add(key);
    }
    return {
      deletedAt: new Date().toISOString(),
      deletedCount: valid.length,
    };
  }

  isDeleted(objectKey: string): boolean {
    return this.deletedKeys.has(objectKey);
  }
}
