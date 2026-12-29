-- =============================================================================
-- TailorLens — Phase 2 Migration: Customer Accounts, Avatars & Subscriptions
-- Non-destructive migration safe to apply on top of 001_initial_schema.sql
-- =============================================================================

-- Extend users with customer profile fields (phone, full name, avatar)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS full_name    TEXT,
  ADD COLUMN IF NOT EXISTS phone_number TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS avatar_url   TEXT;

-- Allow phone-only signups by making email nullable when phone_number exists
ALTER TABLE users
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS chk_users_contact;

ALTER TABLE users
  ADD CONSTRAINT chk_users_contact CHECK (email IS NOT NULL OR phone_number IS NOT NULL);

-- -----------------------------------------------------------------------------
-- Subscription Plans Catalog (All plans currently free during launch beta)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subscription_plans (
  id              TEXT PRIMARY KEY,              -- 'monthly' | 'half_yearly' | 'yearly'
  name            TEXT NOT NULL,
  duration_months SMALLINT NOT NULL CHECK (duration_months > 0),
  regular_price_inr INTEGER NOT NULL CHECK (regular_price_inr >= 0),
  launch_price_inr  INTEGER NOT NULL DEFAULT 0 CHECK (launch_price_inr >= 0),
  is_free_launch  BOOLEAN NOT NULL DEFAULT TRUE,
  badge_text      TEXT,
  features_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order      SMALLINT NOT NULL DEFAULT 10,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id             TEXT NOT NULL REFERENCES subscription_plans(id),
  status              TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'cancelled', 'expired')),
  amount_paid_inr     INTEGER NOT NULL DEFAULT 0,
  payment_provider    TEXT NOT NULL DEFAULT 'launch_free'
                      CHECK (payment_provider IN ('launch_free', 'razorpay', 'stripe', 'play_billing', 'app_store')),
  external_payment_id TEXT,
  started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at          TIMESTAMPTZ NOT NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_active
  ON user_subscriptions(user_id, started_at DESC)
  WHERE status = 'active';

-- Seed Launch-Free Subscription Packs (Monthly / Half-Yearly / Yearly)
INSERT INTO subscription_plans (
  id, name, duration_months, regular_price_inr, launch_price_inr, is_free_launch, badge_text, features_json, sort_order
) VALUES
  (
    'monthly',
    'Monthly Pack',
    1,
    199,
    0,
    TRUE,
    'Flexible',
    '["Unlimited body size checks","Tops, bottoms & collar recommendations","Save family measurement reports","Gallery & camera upload"]'::jsonb,
    10
  ),
  (
    'half_yearly',
    'Half-Yearly Pack',
    6,
    999,
    0,
    TRUE,
    'Save 16%',
    '["Everything in Monthly Pack","Full 6-month measurement drift history","Manual dress-shirt collar overrides","Priority beta updates"]'::jsonb,
    20
  ),
  (
    'yearly',
    'Yearly Pack',
    12,
    1699,
    0,
    TRUE,
    'Best Value',
    '["Everything in Half-Yearly Pack","Unlimited saved family profiles","Early access: Virtual Try-On (drag & drop outfits)","Free launch rate locked during beta"]'::jsonb,
    30
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  duration_months = EXCLUDED.duration_months,
  regular_price_inr = EXCLUDED.regular_price_inr,
  launch_price_inr = EXCLUDED.launch_price_inr,
  is_free_launch = EXCLUDED.is_free_launch,
  badge_text = EXCLUDED.badge_text,
  features_json = EXCLUDED.features_json;
