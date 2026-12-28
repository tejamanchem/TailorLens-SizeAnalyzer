-- =============================================================================
-- TailorLens — Canonical Cross-Category / Cross-Region Size Chart Seed
-- Covers:
--   * 9 garment categories with ease & stretch deltas
--   * Slim / Regular / Relaxed fit modifiers
--   * Male & Female blocks
--   * Regions: ALPHA (XS-XXL), IN, US, UK, EU
-- =============================================================================

-- 1. Garment categories with fabric ease & stretch deltas
INSERT INTO garment_categories (
  id, display_name, group_name, primary_metric, secondary_metric,
  stretch_class, base_ease_cm, stretch_allowance_cm, between_size_margin_cm,
  length_guidance_json, sort_order
) VALUES
  ('tshirt',         'T-Shirt',          'tops',    'chest_bust',  'shoulder_width', 'medium_stretch', 0.0,  2.5, 1.8, '{"note":"Jersey knit drapes naturally over chest"}'::jsonb, 10),
  ('polo',           'Polo Shirt',       'tops',    'chest_bust',  'shoulder_width', 'low_stretch',    1.0,  1.5, 1.8, '{"note":"Pique cotton; slight wash shrinkage accounted"}'::jsonb, 20),
  ('formal_shirt',   'Formal Shirt',     'tops',    'chest_bust',  'neck_collar',    'rigid',          2.4,  0.0, 1.6, '{"note":"Woven non-stretch; prioritize collar + chest room"}'::jsonb, 30),
  ('hoodie',         'Hoodie',           'tops',    'chest_bust',  'sleeve',         'low_stretch',    3.6,  1.2, 2.0, '{"note":"Heavy fleece with layering allowance"}'::jsonb, 40),
  ('jeans_trousers', 'Jeans / Trousers', 'bottoms', 'waist',       'inseam',         'low_stretch',    0.5,  1.0, 1.5, '{"inseamToleranceCm":2.0,"note":"Rigid/low-stretch waist; true numeric fit"}'::jsonb, 50),
  ('track_pants',    'Track Pants',      'bottoms', 'hip',         'waist',          'high_stretch',   2.2,  4.0, 1.9, '{"note":"Elastic drawcord waist; hip-led athletic ease"}'::jsonb, 60),
  ('joggers',        'Joggers',          'bottoms', 'hip',         'thigh',          'high_stretch',   1.6,  3.5, 1.8, '{"note":"Tapered cuff with knit/fleece stretch"}'::jsonb, 70),
  ('shorts',         'Shorts',           'bottoms', 'hip',         'thigh',          'medium_stretch', 1.8,  2.5, 1.8, '{"maleInseamIn":[7,8,9],"femaleInseamIn":[4,5,6]}'::jsonb, 80),
  ('collar_neck',    'Collar / Neck',    'collar',  'neck_collar', NULL,             'rigid',          1.2,  0.0, 0.5, '{"twoFingerEaseCm":1.2,"note":"Supports manual tape-measure override"}'::jsonb, 90)
ON CONFLICT (id) DO NOTHING;

-- 2. Fit preference modifiers (Slim / Regular / Relaxed)
INSERT INTO fit_preference_deltas (fit_pref, group_name, primary_delta_cm, secondary_delta_cm, description) VALUES
  ('slim',    'tops',    -2.2, -0.8, 'Closer torso and armhole silhouette'),
  ('regular', 'tops',     0.0,  0.0, 'Balanced standard retail block'),
  ('relaxed', 'tops',     3.2,  1.2, 'Generous drape and layering room'),
  ('slim',    'bottoms', -1.4, -0.8, 'Tapered seat and thigh profile'),
  ('regular', 'bottoms',  0.0,  0.0, 'Classic straight/standard leg'),
  ('relaxed', 'bottoms',  2.8,  1.6, 'Extra hip, thigh, and stride room'),
  ('slim',    'collar',  -0.2,  0.0, 'Crisp neck fit (min 1.0 cm breathing ease)'),
  ('regular', 'collar',   0.0,  0.0, 'Two-finger dress shirt comfort'),
  ('relaxed', 'collar',   0.6,  0.0, 'Looser open-collar comfort')
ON CONFLICT (fit_pref, group_name) DO NOTHING;

-- 3. Male TOPS cross-region chart (ALPHA, IN, US, UK, EU) — generated across all 4 top categories
WITH male_bands(alpha, sort_ord, cmin, cmax, in_lbl, us_lbl, uk_lbl, eu_lbl) AS (
  VALUES
    ('XS',  1,  84.0,  90.9, 'IN 34', 'US 34', 'UK 34', 'EU 44'),
    ('S',   2,  91.0,  95.9, 'IN 36', 'US 36', 'UK 36', 'EU 46'),
    ('M',   3,  96.0, 100.9, 'IN 38', 'US 38', 'UK 38', 'EU 48'),
    ('L',   4, 101.0, 106.9, 'IN 40', 'US 40', 'UK 40', 'EU 50'),
    ('XL',  5, 107.0, 112.9, 'IN 42', 'US 42', 'UK 42', 'EU 52'),
    ('XXL', 6, 113.0, 121.0, 'IN 44', 'US 44', 'UK 44', 'EU 54')
),
cats(cat_id) AS (
  VALUES ('tshirt'), ('polo'), ('formal_shirt'), ('hoodie')
),
regions(region, col_key) AS (
  VALUES ('ALPHA'::size_region, 'alpha'), ('IN'::size_region, 'in'), ('US'::size_region, 'us'),
         ('UK'::size_region, 'uk'), ('EU'::size_region, 'eu')
)
INSERT INTO size_charts (
  chart_version, sizing_block, garment_category_id, region, size_label, alpha_equivalent,
  sort_order, primary_min_cm, primary_max_cm
)
SELECT
  '2026.1', 'male', c.cat_id, r.region,
  CASE r.col_key
    WHEN 'alpha' THEN b.alpha
    WHEN 'in'    THEN b.in_lbl
    WHEN 'us'    THEN b.us_lbl
    WHEN 'uk'    THEN b.uk_lbl
    WHEN 'eu'    THEN b.eu_lbl
  END,
  b.alpha, b.sort_ord, b.cmin, b.cmax
FROM male_bands b CROSS JOIN cats c CROSS JOIN regions r
ON CONFLICT DO NOTHING;

-- 4. Female TOPS cross-region chart
WITH female_bands(alpha, sort_ord, cmin, cmax, in_lbl, us_lbl, uk_lbl, eu_lbl) AS (
  VALUES
    ('XS',  1,  78.0,  82.9, 'IN 30', 'US 2',  'UK 6',  'EU 34'),
    ('S',   2,  83.0,  87.9, 'IN 32', 'US 4',  'UK 8',  'EU 36'),
    ('M',   3,  88.0,  92.9, 'IN 34', 'US 6',  'UK 10', 'EU 38'),
    ('L',   4,  93.0,  98.9, 'IN 36', 'US 8',  'UK 12', 'EU 40'),
    ('XL',  5,  99.0, 104.9, 'IN 38', 'US 10', 'UK 14', 'EU 42'),
    ('XXL', 6, 105.0, 113.0, 'IN 40', 'US 12', 'UK 16', 'EU 44')
),
cats(cat_id) AS (
  VALUES ('tshirt'), ('polo'), ('formal_shirt'), ('hoodie')
),
regions(region, col_key) AS (
  VALUES ('ALPHA'::size_region, 'alpha'), ('IN'::size_region, 'in'), ('US'::size_region, 'us'),
         ('UK'::size_region, 'uk'), ('EU'::size_region, 'eu')
)
INSERT INTO size_charts (
  chart_version, sizing_block, garment_category_id, region, size_label, alpha_equivalent,
  sort_order, primary_min_cm, primary_max_cm
)
SELECT
  '2026.1', 'female', c.cat_id, r.region,
  CASE r.col_key
    WHEN 'alpha' THEN b.alpha
    WHEN 'in'    THEN b.in_lbl
    WHEN 'us'    THEN b.us_lbl
    WHEN 'uk'    THEN b.uk_lbl
    WHEN 'eu'    THEN b.eu_lbl
  END,
  b.alpha, b.sort_ord, b.cmin, b.cmax
FROM female_bands b CROSS JOIN cats c CROSS JOIN regions r
ON CONFLICT DO NOTHING;

-- 5. Male BOTTOMS — Athletic (track_pants, joggers, shorts) hip-led bands
WITH male_hip(alpha, sort_ord, hmin, hmax, in_lbl, us_lbl, uk_lbl, eu_lbl) AS (
  VALUES
    ('XS',  1,  86.0,  90.9, 'IN 28', 'US XS',  'UK XS',  'EU 44'),
    ('S',   2,  91.0,  95.9, 'IN 30', 'US S',   'UK S',   'EU 46'),
    ('M',   3,  96.0, 100.9, 'IN 32', 'US M',   'UK M',   'EU 48'),
    ('L',   4, 101.0, 106.9, 'IN 34', 'US L',   'UK L',   'EU 50'),
    ('XL',  5, 107.0, 112.9, 'IN 36', 'US XL',  'UK XL',  'EU 52'),
    ('XXL', 6, 113.0, 121.0, 'IN 38', 'US XXL', 'UK XXL', 'EU 54')
),
cats(cat_id) AS (
  VALUES ('track_pants'), ('joggers'), ('shorts')
),
regions(region, col_key) AS (
  VALUES ('ALPHA'::size_region, 'alpha'), ('IN'::size_region, 'in'), ('US'::size_region, 'us'),
         ('UK'::size_region, 'uk'), ('EU'::size_region, 'eu')
)
INSERT INTO size_charts (
  chart_version, sizing_block, garment_category_id, region, size_label, alpha_equivalent,
  sort_order, primary_min_cm, primary_max_cm
)
SELECT
  '2026.1', 'male', c.cat_id, r.region,
  CASE r.col_key
    WHEN 'alpha' THEN b.alpha
    WHEN 'in'    THEN b.in_lbl
    WHEN 'us'    THEN b.us_lbl
    WHEN 'uk'    THEN b.uk_lbl
    WHEN 'eu'    THEN b.eu_lbl
  END,
  b.alpha, b.sort_ord, b.hmin, b.hmax
FROM male_hip b CROSS JOIN cats c CROSS JOIN regions r
ON CONFLICT DO NOTHING;

-- 6. Female BOTTOMS — Athletic (track_pants, joggers, shorts) hip-led bands
WITH female_hip(alpha, sort_ord, hmin, hmax, in_lbl, us_lbl, uk_lbl, eu_lbl) AS (
  VALUES
    ('XS',  1,  84.0,  89.9, 'IN 26', 'US 2',  'UK 6',  'EU 34'),
    ('S',   2,  90.0,  94.9, 'IN 28', 'US 4',  'UK 8',  'EU 36'),
    ('M',   3,  95.0,  99.9, 'IN 30', 'US 6',  'UK 10', 'EU 38'),
    ('L',   4, 100.0, 105.9, 'IN 32', 'US 8',  'UK 12', 'EU 40'),
    ('XL',  5, 106.0, 111.9, 'IN 34', 'US 10', 'UK 14', 'EU 42'),
    ('XXL', 6, 112.0, 120.0, 'IN 36', 'US 12', 'UK 16', 'EU 44')
),
cats(cat_id) AS (
  VALUES ('track_pants'), ('joggers'), ('shorts')
),
regions(region, col_key) AS (
  VALUES ('ALPHA'::size_region, 'alpha'), ('IN'::size_region, 'in'), ('US'::size_region, 'us'),
         ('UK'::size_region, 'uk'), ('EU'::size_region, 'eu')
)
INSERT INTO size_charts (
  chart_version, sizing_block, garment_category_id, region, size_label, alpha_equivalent,
  sort_order, primary_min_cm, primary_max_cm
)
SELECT
  '2026.1', 'female', c.cat_id, r.region,
  CASE r.col_key
    WHEN 'alpha' THEN b.alpha
    WHEN 'in'    THEN b.in_lbl
    WHEN 'us'    THEN b.us_lbl
    WHEN 'uk'    THEN b.uk_lbl
    WHEN 'eu'    THEN b.eu_lbl
  END,
  b.alpha, b.sort_ord, b.hmin, b.hmax
FROM female_hip b CROSS JOIN cats c CROSS JOIN regions r
ON CONFLICT DO NOTHING;

-- 7. Jeans / Trousers numeric waist bands (Male & Female)
WITH waist_bands(block, alpha, sort_ord, wmin, wmax, lbl_in, lbl_eu) AS (
  VALUES
    ('male'::sizing_block,   'XS',  1, 69.0, 73.9, '28', '44'),
    ('male'::sizing_block,   'S',   2, 74.0, 78.9, '30', '46'),
    ('male'::sizing_block,   'M',   3, 79.0, 83.9, '32', '48'),
    ('male'::sizing_block,   'L',   4, 84.0, 88.9, '34', '50'),
    ('male'::sizing_block,   'XL',  5, 89.0, 94.9, '36', '52'),
    ('male'::sizing_block,   'XXL', 6, 95.0, 102.0,'38', '54'),
    ('female'::sizing_block, 'XS',  1, 60.0, 64.9, '24', '34'),
    ('female'::sizing_block, 'S',   2, 65.0, 69.9, '26', '36'),
    ('female'::sizing_block, 'M',   3, 70.0, 74.9, '28', '38'),
    ('female'::sizing_block, 'L',   4, 75.0, 80.9, '30', '40'),
    ('female'::sizing_block, 'XL',  5, 81.0, 86.9, '32', '42'),
    ('female'::sizing_block, 'XXL', 6, 87.0, 94.0, '34', '44')
)
INSERT INTO size_charts (
  chart_version, sizing_block, garment_category_id, region, size_label, alpha_equivalent,
  sort_order, primary_min_cm, primary_max_cm
)
SELECT '2026.1', w.block, 'jeans_trousers', r.region,
  CASE WHEN r.region = 'EU' THEN 'EU ' || w.lbl_eu
       WHEN r.region = 'ALPHA' THEN w.alpha
       ELSE w.lbl_in END,
  w.alpha, w.sort_ord, w.wmin, w.wmax
FROM waist_bands w
CROSS JOIN (VALUES ('ALPHA'::size_region), ('IN'::size_region), ('US'::size_region), ('UK'::size_region), ('EU'::size_region)) AS r(region)
ON CONFLICT DO NOTHING;

-- 8. Collar / Neck chart (supports 0.5-inch increments & EU cm collars)
WITH collar_bands(block, alpha, sort_ord, nmin, nmax, in_lbl, cm_lbl) AS (
  VALUES
    ('male'::sizing_block,   'S',   1, 35.5, 37.0, '14.5"', '37 cm'),
    ('male'::sizing_block,   'M',   2, 37.1, 38.4, '15.0"', '38 cm'),
    ('male'::sizing_block,   'M',   3, 38.5, 39.7, '15.5"', '39 cm'),
    ('male'::sizing_block,   'L',   4, 39.8, 41.0, '16.0"', '41 cm'),
    ('male'::sizing_block,   'L',   5, 41.1, 42.3, '16.5"', '42 cm'),
    ('male'::sizing_block,   'XL',  6, 42.4, 43.6, '17.0"', '43 cm'),
    ('male'::sizing_block,   'XL',  7, 43.7, 45.0, '17.5"', '44 cm'),
    ('male'::sizing_block,   'XXL', 8, 45.1, 47.0, '18.0"', '46 cm'),
    ('female'::sizing_block, 'XS',  1, 32.0, 33.4, '13.0"', '33 cm'),
    ('female'::sizing_block, 'S',   2, 33.5, 34.9, '13.5"', '34 cm'),
    ('female'::sizing_block, 'M',   3, 35.0, 36.2, '14.0"', '36 cm'),
    ('female'::sizing_block, 'L',   4, 36.3, 37.6, '14.5"', '37 cm'),
    ('female'::sizing_block, 'XL',  5, 37.7, 39.5, '15.0"', '38 cm')
)
INSERT INTO size_charts (
  chart_version, sizing_block, garment_category_id, region, size_label, alpha_equivalent,
  sort_order, primary_min_cm, primary_max_cm
)
SELECT '2026.1', c.block, 'collar_neck', r.region,
  CASE WHEN r.region = 'EU' THEN c.cm_lbl
       WHEN r.region = 'ALPHA' THEN c.alpha
       ELSE c.in_lbl END,
  c.alpha, c.sort_ord, c.nmin, c.nmax
FROM collar_bands c
CROSS JOIN (VALUES ('IN'::size_region), ('US'::size_region), ('UK'::size_region), ('EU'::size_region)) AS r(region)
ON CONFLICT DO NOTHING;
