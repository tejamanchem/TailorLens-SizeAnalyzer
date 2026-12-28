-- =============================================================================
-- TailorLens — PostgreSQL Schema (Migration 001)
-- Target: PostgreSQL 15+
-- Notes:
--   * All body measurements are canonically stored in centimeters (metric).
--     Inches are exposed as STORED GENERATED columns to avoid drift.
--   * Zero raw photos or image blobs are stored in PostgreSQL.
--   * Biometric consent is versioned, immutable, and required before any scan.
--   * audit_logs is append-only (enforced by database trigger).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Enumerations
-- -----------------------------------------------------------------------------
CREATE TYPE sizing_block AS ENUM ('male', 'female');
CREATE TYPE unit_preference AS ENUM ('in', 'cm');
CREATE TYPE fit_preference AS ENUM ('slim', 'regular', 'relaxed');
CREATE TYPE confidence_band AS ENUM ('high', 'medium', 'low');
CREATE TYPE measurement_source AS ENUM ('cv_estimate', 'manual_override');
CREATE TYPE size_region AS ENUM ('ALPHA', 'IN', 'US', 'UK', 'EU');
CREATE TYPE fabric_stretch_class AS ENUM ('rigid', 'low_stretch', 'medium_stretch', 'high_stretch');

CREATE TYPE scan_status AS ENUM (
  'pending_upload',
  'photo_uploaded',
  'pose_extracted',
  'mesh_fitted',
  'sizing_computed',
  'failed',
  'expired'
);

CREATE TYPE measurement_key AS ENUM (
  'height',
  'shoulder_width',
  'chest_bust',
  'waist',
  'hip',
  'sleeve',
  'inseam',
  'outseam',
  'thigh',
  'neck_collar'
);

CREATE TYPE garment_group AS ENUM ('tops', 'bottoms', 'collar');

-- -----------------------------------------------------------------------------
-- Helper trigger function for updated_at timestamps
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. Users & Authentication Sessions
-- -----------------------------------------------------------------------------
CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email             TEXT NOT NULL UNIQUE,
  password_hash     TEXT,                         -- NULL for SSO/passkey-only accounts
  auth_provider     TEXT NOT NULL DEFAULT 'email' CHECK (auth_provider IN ('email', 'apple', 'google')),
  is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_deletion', 'deleted')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at        TIMESTAMPTZ
);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE auth_sessions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  device_id          TEXT,
  platform           TEXT CHECK (platform IN ('ios', 'android', 'web')),
  expires_at         TIMESTAMPTZ NOT NULL,
  revoked_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id) WHERE revoked_at IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Biometric Consent Records (GDPR / DPDP / BIPA compliance)
-- -----------------------------------------------------------------------------
CREATE TABLE biometric_consents (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  policy_version     TEXT NOT NULL,               -- e.g. '2026-12-v1'
  consent_scope      TEXT NOT NULL DEFAULT 'temporary_pose_and_mesh_extraction',
  granted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at         TIMESTAMPTZ,
  retention_ttl_mins INTEGER NOT NULL DEFAULT 15 CHECK (retention_ttl_mins BETWEEN 1 AND 60),
  app_version        TEXT,
  ip_hash            TEXT,                        -- SHA-256 salted hash, not raw IP
  user_agent         TEXT
);

CREATE INDEX idx_consents_active_user
  ON biometric_consents(user_id, policy_version)
  WHERE revoked_at IS NULL;

-- -----------------------------------------------------------------------------
-- 3. Profiles (Self & Family Members)
-- -----------------------------------------------------------------------------
CREATE TABLE profiles (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name           TEXT NOT NULL,
  relationship           TEXT NOT NULL DEFAULT 'self'
                         CHECK (relationship IN ('self', 'partner', 'child', 'parent', 'other')),
  sizing_block           sizing_block NOT NULL,
  preferred_unit         unit_preference NOT NULL DEFAULT 'in',
  preferred_region       size_region NOT NULL DEFAULT 'IN',
  default_fit_preference fit_preference NOT NULL DEFAULT 'regular',
  height_anchor_cm       NUMERIC(5,2) CHECK (height_anchor_cm BETWEEN 80 AND 250),
  weight_anchor_kg       NUMERIC(5,2) CHECK (weight_anchor_kg BETWEEN 15 AND 300),
  manual_collar_cm       NUMERIC(4,2) CHECK (manual_collar_cm BETWEEN 28 AND 58),
  is_default             BOOLEAN NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at             TIMESTAMPTZ
);

CREATE INDEX idx_profiles_user ON profiles(user_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX idx_profiles_one_default_per_user
  ON profiles(user_id)
  WHERE is_default = TRUE AND deleted_at IS NULL;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Scans & Ephemeral Object Tracking (NO photo blobs stored here)
-- -----------------------------------------------------------------------------
CREATE TABLE scans (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id              UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  consent_id              UUID NOT NULL REFERENCES biometric_consents(id),
  status                  scan_status NOT NULL DEFAULT 'pending_upload',
  progress_pct            SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),

  -- Ephemeral object keys (cleared or confirmed deleted immediately after mesh_fitted)
  front_object_key        TEXT NOT NULL,
  side_object_key         TEXT NOT NULL,
  upload_expires_at       TIMESTAMPTZ NOT NULL,
  object_ttl_expires_at   TIMESTAMPTZ NOT NULL,
  photos_deleted_at       TIMESTAMPTZ,

  -- Capture context & scale anchor snapshot
  sizing_block_snapshot   sizing_block NOT NULL,
  height_anchor_cm        NUMERIC(5,2),
  weight_anchor_kg        NUMERIC(5,2),
  capture_warnings        JSONB NOT NULL DEFAULT '[]'::jsonb, -- e.g. ["baggy_clothing", "dim_light"]

  -- Model lineage & confidence
  cv_model_version        TEXT,
  sizing_engine_version   TEXT,
  overall_confidence_pct  NUMERIC(5,2) CHECK (overall_confidence_pct BETWEEN 0 AND 100),
  overall_confidence_band confidence_band,
  failure_code            TEXT,
  failure_message         TEXT,

  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at            TIMESTAMPTZ,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_scans_profile_created ON scans(profile_id, created_at DESC);
CREATE INDEX idx_scans_pending_deletion
  ON scans(object_ttl_expires_at)
  WHERE photos_deleted_at IS NULL;

CREATE TRIGGER trg_scans_updated_at
  BEFORE UPDATE ON scans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Body Measurements (Metric canonical + generated inches)
-- -----------------------------------------------------------------------------
CREATE TABLE body_measurements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id         UUID NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  profile_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  key             measurement_key NOT NULL,
  value_cm        NUMERIC(6,2) NOT NULL CHECK (value_cm > 0 AND value_cm < 300),
  value_in        NUMERIC(6,2) GENERATED ALWAYS AS (ROUND((value_cm / 2.54)::numeric, 2)) STORED,
  std_dev_cm      NUMERIC(5,2) NOT NULL DEFAULT 0.0 CHECK (std_dev_cm >= 0),
  std_dev_in      NUMERIC(5,2) GENERATED ALWAYS AS (ROUND((std_dev_cm / 2.54)::numeric, 2)) STORED,
  confidence_pct  NUMERIC(5,2) NOT NULL CHECK (confidence_pct BETWEEN 0 AND 100),
  confidence_band confidence_band NOT NULL,
  source          measurement_source NOT NULL DEFAULT 'cv_estimate',
  recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scan_id, key)
);

-- Fast drift-over-time query per profile & metric
CREATE INDEX idx_body_measurements_drift
  ON body_measurements(profile_id, key, recorded_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Canonical Garment Categories & Ease / Stretch Deltas
-- -----------------------------------------------------------------------------
CREATE TABLE garment_categories (
  id                    TEXT PRIMARY KEY,          -- e.g. 'tshirt', 'formal_shirt', 'jeans_trousers', 'track_pants'
  display_name          TEXT NOT NULL,
  group_name            garment_group NOT NULL,
  primary_metric        measurement_key NOT NULL,
  secondary_metric      measurement_key,
  stretch_class         fabric_stretch_class NOT NULL,

  -- Base garment ease added over raw body measurement (cm).
  -- Rigid garments (formal shirts, jeans) require positive ease or strict tolerance;
  -- high-stretch garments (track pants, joggers) allow tighter nominal bands.
  base_ease_cm          NUMERIC(5,2) NOT NULL DEFAULT 0.0,
  stretch_allowance_cm  NUMERIC(5,2) NOT NULL DEFAULT 0.0,
  between_size_margin_cm NUMERIC(4,2) NOT NULL DEFAULT 1.8,

  -- Optional category-specific inseam / length notes
  length_guidance_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order            SMALLINT NOT NULL DEFAULT 100,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE fit_preference_deltas (
  fit_pref            fit_preference NOT NULL,
  group_name          garment_group NOT NULL,
  primary_delta_cm    NUMERIC(5,2) NOT NULL DEFAULT 0.0,
  secondary_delta_cm  NUMERIC(5,2) NOT NULL DEFAULT 0.0,
  description         TEXT NOT NULL,
  PRIMARY KEY (fit_pref, group_name)
);

-- -----------------------------------------------------------------------------
-- 7. Canonical Cross-Category / Cross-Region Size Charts
-- -----------------------------------------------------------------------------
CREATE TABLE size_charts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chart_version       TEXT NOT NULL DEFAULT '2026.1',
  sizing_block        sizing_block NOT NULL,
  garment_category_id TEXT NOT NULL REFERENCES garment_categories(id),
  region              size_region NOT NULL,
  size_label          TEXT NOT NULL,               -- e.g. 'M', '40', 'EU 50', '32x32', '15.5'
  alpha_equivalent    TEXT,                        -- Canonical mapping back to XS..XXL
  sort_order          SMALLINT NOT NULL,

  -- Body measurement ranges in canonical cm (auto-generated inches for display)
  primary_min_cm      NUMERIC(6,2) NOT NULL,
  primary_max_cm      NUMERIC(6,2) NOT NULL,
  primary_min_in      NUMERIC(6,2) GENERATED ALWAYS AS (ROUND((primary_min_cm / 2.54)::numeric, 2)) STORED,
  primary_max_in      NUMERIC(6,2) GENERATED ALWAYS AS (ROUND((primary_max_cm / 2.54)::numeric, 2)) STORED,

  secondary_min_cm    NUMERIC(6,2),
  secondary_max_cm    NUMERIC(6,2),
  secondary_min_in    NUMERIC(6,2) GENERATED ALWAYS AS (
    CASE WHEN secondary_min_cm IS NOT NULL THEN ROUND((secondary_min_cm / 2.54)::numeric, 2) END
  ) STORED,
  secondary_max_in    NUMERIC(6,2) GENERATED ALWAYS AS (
    CASE WHEN secondary_max_cm IS NOT NULL THEN ROUND((secondary_max_cm / 2.54)::numeric, 2) END
  ) STORED,

  -- Category-specific ease adjustment override (e.g., relaxed track pants vs rigid jeans)
  ease_override_cm    NUMERIC(5,2),
  effective_from      DATE NOT NULL DEFAULT CURRENT_DATE,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,

  CHECK (primary_max_cm > primary_min_cm),
  UNIQUE (chart_version, sizing_block, garment_category_id, region, size_label)
);

CREATE INDEX idx_size_charts_lookup
  ON size_charts(sizing_block, garment_category_id, region, sort_order)
  WHERE is_active = TRUE;

-- -----------------------------------------------------------------------------
-- 8. Persisted Scan Recommendations (Recomputable on fit/region/collar change)
-- -----------------------------------------------------------------------------
CREATE TABLE scan_recommendations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id              UUID NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  garment_category_id  TEXT NOT NULL REFERENCES garment_categories(id),
  fit_pref             fit_preference NOT NULL,
  region               size_region NOT NULL,
  recommended_label    TEXT NOT NULL,
  alpha_equivalent     TEXT,
  secondary_candidate  TEXT,                       -- Populated when between sizes (e.g. 'XL')
  is_between_sizes     BOOLEAN NOT NULL DEFAULT FALSE,
  applied_ease_cm      NUMERIC(5,2) NOT NULL DEFAULT 0.0,
  applied_source       measurement_source NOT NULL DEFAULT 'cv_estimate',
  confidence_band      confidence_band NOT NULL,
  explanation          TEXT NOT NULL,
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  computed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scan_id, garment_category_id, fit_pref, region)
);

CREATE INDEX idx_scan_recs_lookup
  ON scan_recommendations(scan_id, fit_pref, region);

-- -----------------------------------------------------------------------------
-- 9. Append-Only Audit Logs (Privacy, Consent & Photo Deletion Proof)
-- -----------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type   TEXT NOT NULL CHECK (actor_type IN ('user', 'system', 'cv_worker', 'admin')),
  actor_id     TEXT NOT NULL,
  user_id      UUID,                               -- Intentionally no FK cascade so deletion logs remain
  action       TEXT NOT NULL,                      -- e.g. 'consent.granted', 'photo.deleted', 'scan.viewed'
  resource_type TEXT NOT NULL,
  resource_id  TEXT NOT NULL,
  metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_hash      TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_user_time ON audit_logs(user_id, created_at DESC);
CREATE INDEX idx_audit_resource ON audit_logs(resource_type, resource_id);

CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % operations are prohibited', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

-- -----------------------------------------------------------------------------
-- Convenience View: Canonical chart display in both CM and Inches
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_canonical_size_charts AS
SELECT
  sc.chart_version,
  sc.sizing_block,
  gc.group_name,
  gc.id AS garment_category_id,
  gc.display_name AS garment_name,
  gc.stretch_class,
  COALESCE(sc.ease_override_cm, gc.base_ease_cm) AS effective_ease_cm,
  gc.stretch_allowance_cm,
  sc.region,
  sc.size_label,
  sc.alpha_equivalent,
  sc.primary_min_cm,
  sc.primary_max_cm,
  sc.primary_min_in,
  sc.primary_max_in,
  sc.secondary_min_cm,
  sc.secondary_max_cm,
  sc.secondary_min_in,
  sc.secondary_max_in
FROM size_charts sc
JOIN garment_categories gc ON gc.id = sc.garment_category_id
WHERE sc.is_active = TRUE AND gc.is_active = TRUE;
