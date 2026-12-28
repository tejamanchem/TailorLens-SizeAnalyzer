# TailorLens — Privacy & Security Checklist (Deliverable 5)

TailorLens processes biometric body imagery solely to extract numeric clothing measurements. These controls enforce **zero photo retention**, **least-privilege upload/access**, and **verifiable consent compliance** (GDPR, India DPDP Act 2023, CCPA, and BIPA-style biometric laws).

## 1. Biometric Consent & Legal Gate
- [ ] Require explicit, unchecked-by-default biometric consent before opening the camera or issuing upload URLs.
- [ ] Persist consent version (`policy_version`), timestamp, salted IP hash, and retention TTL in `biometric_consents`.
- [ ] Enforce server-side check inside `POST /v1/scans`: return `403 CONSENT_REQUIRED` if no active, unrevoked consent exists.
- [ ] Provide one-tap **Revoke Consent & Delete Profile Data** inside app settings (hard-delete profiles, measurements, and trigger immediate object cleanup while keeping immutable anonymized `audit_logs`).
- [ ] Add age-gate / parental-consent workflow when creating `relationship = 'child'` family profiles.

## 2. On-Device Capture & Metadata Stripping
- [ ] Never request location/GPS permissions for camera capture.
- [ ] Re-encode Front & Side frames on-device (JPEG quality 85–90, max dimension 1440px) before upload to strip EXIF, GPS, XMP, IPTC, and camera serial metadata.
- [ ] Keep captured frames in volatile app cache only; unlink temp files immediately after `PUT` upload completes or fails.
- [ ] Exclude capture cache directories from iOS iCloud backup (`NSURLIsExcludedFromBackupKey`) and Android Auto Backup (`android:allowBackup="false"`).
- [ ] Store JWT access/refresh tokens exclusively in `expo-secure-store` (iOS Keychain / Android Keystore) — never `AsyncStorage`.

## 3. Pre-Signed Object Storage (S3 / GCS)
- [ ] Keep the raw-scan bucket **100% private** (block all public ACLs and bucket policies).
- [ ] Enforce TLS 1.2+ only (`aws:SecureTransport = false` deny policy).
- [ ] Enable server-side encryption at rest with KMS / AES-256 (`x-amz-server-side-encryption`).
- [ ] Issue separate short-lived pre-signed `PUT` URLs per frame (`front`, `side`) with:
  - TTL: **<= 5 minutes**
  - Exact `Content-Type: image/jpeg` lock
  - Exact `content-length-range` policy (e.g., 10 KB – 10 MB)
  - Randomized non-guessable keys: `scans/{userIdHash}/{scanId}/front-{uuid}.jpg` (never email or name)
- [ ] Disable S3/GCS bucket versioning and access-log payload capture on the raw-scan bucket so deleted photos cannot linger in version history.

## 4. Automatic Image TTL & Guaranteed Deletion
- [ ] **Primary path (immediate)**: In the CV worker `finally` block (runs on success AND failure), immediately issue `DELETE` on both `front_object_key` and `side_object_key`.
- [ ] Record `photos_deleted_at` in `scans` and append a `photo.deleted` record to `audit_logs` once deletion succeeds.
- [ ] **Secondary path (defense-in-depth)**: Configure bucket lifecycle expiration rule (`infra/minio/lifecycle.json` locally; S3 Lifecycle / GCS Object Lifecycle in prod) to hard-delete any orphaned object under `scans/` (including incomplete multipart uploads).
- [ ] Run a scheduled sweeper job every 10 minutes looking for scans where `photos_deleted_at IS NULL AND object_ttl_expires_at < NOW()`, force-deleting them and alerting on-call if count > 0.

## 5. CV Worker & Internal Service Security
- [ ] Server-side re-strip all EXIF/XMP metadata and validate true image magic bytes (`FF D8 FF` JPEG, `89 50 4E 47` PNG) before decoding.
- [ ] Guard against decompression bombs (`Image.MAX_IMAGE_PIXELS`) and oversized buffers (`CV_MAX_IMAGE_BYTES`).
- [ ] Never write raw uploaded images to persistent disk volumes — process strictly in RAM (`io.BytesIO`) or ephemeral `tmpfs`, explicitly clearing references after inference.
- [ ] Never log base64 payloads, signed URLs, or full body images in application logs or APM/Sentry traces.
- [ ] Authenticate API ↔ CV Worker requests with mTLS (prod) and/or constant-time HMAC / internal API key (`X-Internal-API-Key`). Keep the CV worker on a private VPC subnet with zero public ingress.

## 6. Database, API & Observability Hardening
- [ ] Enforce row-level ownership checks on every `/v1/profiles`, `/v1/scans`, and `/v1/measurements` endpoint (prevent IDOR across users).
- [ ] Rate-limit `POST /v1/scans` per user and IP to prevent GPU cost-exhaustion attacks.
- [ ] Keep `audit_logs` append-only via database trigger (`trg_audit_logs_immutable`) and avoid PII inside `audit_logs.metadata`.
- [ ] Pin SSE stream auth via short-lived stream token or bearer header; verify `scan.user_id === session.userId`.
- [ ] Include periodic automated penetration / DAST checks and bucket-empty verification assertions in staging CI/CD.
