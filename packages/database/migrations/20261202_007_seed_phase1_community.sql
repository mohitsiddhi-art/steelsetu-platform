-- 20261202_007_seed_phase1_community.sql
-- Phase 1 — realistic initial content seed for Community & Trust.
--
-- Idempotent: every insert is guarded by ON CONFLICT DO NOTHING against a
-- stable key (supplier_id, (supplier_id, badge_code), or a fixed row uuid),
-- so re-running never duplicates rows and never overwrites live data.
--
-- Supplier trust is DERIVED from the live `suppliers` rows (rating,
-- review_count, is_verified, is_featured) rather than hard-coded, so it
-- stays correct if the catalogue changes before the next run. Badges are
-- awarded from the `trust_badges` thresholds seeded in migration 006.
--
-- The community content is realistic West Bengal iron & steel trade
-- material (TMT, GI/PPGL sheets & coils, Durgapur/Howrah/Kolkata mandi
-- rates and transport), tied to the live `community_groups` ids:
--   cg_contractors, cg_fabricators, cg_buyers, cg_dealers, cg_logistics, cg_qa
--
-- ADDITIVE ONLY. No existing row is updated or deleted.

BEGIN;

-- ===========================================================================
-- 1. supplier_trust_scores — one row per supplier, score derived live
-- ===========================================================================

WITH scored AS (
  SELECT
    s.id AS supplier_id,
    LEAST(100, ROUND(
      COALESCE(s.rating, 4.0)::numeric * 18
      + LEAST(s.review_count, 500) / 50.0
      + CASE WHEN s.is_featured THEN 4 ELSE 0 END
      + CASE WHEN s.is_verified THEN 2 ELSE 0 END
    )) AS trust_score
  FROM public.suppliers s
)
INSERT INTO public.supplier_trust_scores (
  supplier_id, trust_score, verification_status, tier,
  response_rate_pct, on_time_delivery_pct, complaint_count, order_count,
  last_computed_at
)
SELECT
  sc.supplier_id,
  sc.trust_score,
  CASE WHEN s.is_verified THEN 'verified' ELSE 'pending' END,
  CASE
    WHEN sc.trust_score >= 95 THEN 'platinum'
    WHEN sc.trust_score >= 88 THEN 'gold'
    WHEN sc.trust_score >= 78 THEN 'silver'
    ELSE 'bronze'
  END,
  LEAST(99, sc.trust_score + 2),
  LEAST(98, sc.trust_score - 3),
  FLOOR((100 - sc.trust_score) / 15)::int,
  (s.review_count * 3 + 10),
  now()
FROM scored sc
JOIN public.suppliers s ON s.id = sc.supplier_id
ON CONFLICT (supplier_id) DO NOTHING;

-- ===========================================================================
-- 2. supplier_badges — award every badge whose threshold the score clears
-- ===========================================================================

INSERT INTO public.supplier_badges (supplier_id, badge_code)
SELECT sts.supplier_id, b.code
FROM public.supplier_trust_scores sts
JOIN public.trust_badges b
  ON sts.trust_score >= b.min_score
 AND (b.code <> 'mill_certified'
      OR EXISTS (SELECT 1 FROM public.suppliers s
                 WHERE s.id = sts.supplier_id AND s.supplier_type = 'mill'))
 AND (b.code <> 'zero_dispute' OR sts.complaint_count = 0)
ON CONFLICT (supplier_id, badge_code) DO NOTHING;

-- ===========================================================================
-- 3. community_questions — technical Q&A feed
-- ===========================================================================

INSERT INTO public.community_questions (
  id, group_id, author_name, company, title, content,
  standard_ref, is_verified_answer, upvotes, created_at
) VALUES
  ('b2000000-0000-4000-8000-000000000001', 'cg_qa',
   'Rajesh Agarwal', 'Agarwal Steel Traders',
   'Allowable rolling tolerance on 0.50mm PPGL profile sheet as per IS 277',
   'What is the acceptable thickness tolerance for a 0.50mm colour-coated galvalume (PPGL) sheet from JSW/Tata mills under IS 277? A Barasat PEB client is disputing 0.47 vs 0.50 on a kanta-verified lot.',
   'IS 277 Clause 7.2', true, 42, now() - interval '2 hours'),

  ('b2000000-0000-4000-8000-000000000002', 'cg_qa',
   'Vikram Singhi', 'Singhi Enterprises',
   'How to verify MTC heat and batch numbers for Fe 550D rebar (IS 1786:2008)?',
   'Dankuni project consultants want digital MTC cross-verification against the heat numbers stamped on the rebar ribs. What is the correct field-by-field check against IS 1786:2008?',
   'IS 1786:2008', false, 29, now() - interval '5 hours'),

  ('b2000000-0000-4000-8000-000000000003', 'cg_qa',
   'Sanjay Burman', 'Bengal Roofing Solutions',
   'GI sheet 80 GSM vs 120 GSM — which suits Howrah monsoon and coastal humidity?',
   'For a Howrah godown roof, is 80 GSM GI (IS 277) enough or should we specify 120 GSM? We are comparing JSW and Jindal GI profile sheets and want to avoid cut-edge rust within 5 years.',
   'IS 277', true, 35, now() - interval '1 day'),

  ('b2000000-0000-4000-8000-000000000004', 'cg_buyers',
   'Subhash Guha', 'Guha Infrastructure Ltd',
   'How is the Burrabazar rolling margin on TMT Fe 500D calculated per truck?',
   'Our purchase team sees a rolling margin charged separately on truck lots. Is it calculated on theoretical weight vs actual weighbridge (kanta) weight, and what is a normal margin for 12mm Fe 500D?',
   'Trade Practice', false, 18, now() - interval '1 day 3 hours'),

  ('b2000000-0000-4000-8000-000000000005', 'cg_fabricators',
   'Amit Jhunjhunwala', 'Jhunjhunwala Roofing Solutions',
   'Durgapur mill dispatch lead time: SRMB vs SEL Tiger in peak PEB season?',
   'Planning 18 MT PPGL and 12 MT structural for a Barasat PEB shed. What is the realistic dispatch lead time from SRMB Durgapur and Shyam Metalics (SEL Tiger) Durgapur in the peak season?',
   'Logistics', false, 12, now() - interval '2 days'),

  ('b2000000-0000-4000-8000-000000000006', 'cg_contractors',
   'Prakash Yadav', 'Eastern Infra Projects',
   'Fe 500D vs Fe 550D for high-rise columns — cost vs strength trade-off?',
   'For a 14-floor Howrah project, is moving from Fe 500D to Fe 550D TMT worth the premium on column steel? Looking at steel saving vs ductility and splicing considerations per IS 13920.',
   'IS 13920', true, 26, now() - interval '3 days')
ON CONFLICT (id) DO NOTHING;

-- ===========================================================================
-- 4. community_answers — the replies trigger keeps `replies_count` in sync
-- ===========================================================================

INSERT INTO public.community_answers (
  id, question_id, author_name, company, content,
  upvotes, is_verified, created_at
) VALUES
  ('b3000000-0000-4000-8000-000000000001',
   'b2000000-0000-4000-8000-000000000001',
   'Steelsetu Standards Desk', 'Steelsetu',
   'Under IS 277 Clause 7.2 the thickness tolerance for coated sheet in this class is on the order of plus/minus 0.05 mm, so 0.47 on a kanta-verified lot is within tolerance. Always reference the mill MTC thickness and take micrometer readings at three points per sheet.',
   31, true, now() - interval '1 hour'),

  ('b3000000-0000-4000-8000-000000000002',
   'b2000000-0000-4000-8000-000000000001',
   'Mahua Dutta', 'Dutta Fabricators',
   'In practice the mill MTC thickness is the reference figure. Get the micrometer reading on the flat web, not the rib, and photograph the MTC batch against the sheet markings before accepting.',
   9, false, now() - interval '40 minutes'),

  ('b3000000-0000-4000-8000-000000000003',
   'b2000000-0000-4000-8000-000000000002',
   'Steelsetu Standards Desk', 'Steelsetu',
   'Check heat number, grade (Fe 550D), yield and tensile strength, and elongation of at least 14.5 percent on the MTC, then cross-check against the heat number embossed on the rebar rib. Mismatched heat numbers are the usual red flag.',
   22, true, now() - interval '4 hours'),

  ('b3000000-0000-4000-8000-000000000004',
   'b2000000-0000-4000-8000-000000000003',
   'Rohit Sen', 'Kolkata Galvanizing Co.',
   'For Howrah humidity specify 120 GSM coating with chromate passivation and paint the cut edges. 80 GSM is adequate only for dry inland locations; near the coast go higher.',
   17, true, now() - interval '20 hours'),

  ('b3000000-0000-4000-8000-000000000005',
   'b2000000-0000-4000-8000-000000000004',
   'Burrabazar Trade Desk', 'Singhi Enterprises',
   'Rolling margin equals theoretical weight minus actual weighbridge weight, divided by theoretical weight, times 100. A normal band for 12mm Fe 500D is 2 to 4 percent. Always reconcile against the kanta slip on the same truck.',
   14, true, now() - interval '1 day'),

  ('b3000000-0000-4000-8000-000000000006',
   'b2000000-0000-4000-8000-000000000005',
   'Durgapur Logistics Cell', 'Burrabazar Freight Desk',
   'In peak PEB season SRMB Durgapur runs about 7 to 10 working days, while SEL Tiger runs 5 to 8 days for ready-stock sections. Book the trailer independently so dispatch bundling does not add delay.',
   8, false, now() - interval '1 day 20 hours'),

  ('b3000000-0000-4000-8000-000000000007',
   'b2000000-0000-4000-8000-000000000006',
   'S. Bose and Associates', 'Structural Consultants Kolkata',
   'Fe 550D can save roughly 8 to 10 percent reinforcement but has lower elongation than Fe 500D. In seismic zones confirm the supplier guarantees Fe 550D elongation of at least 14.5 percent and the required ductility class per IS 13920 before switching.',
   11, true, now() - interval '2 days 20 hours')
ON CONFLICT (id) DO NOTHING;

-- ===========================================================================
-- 5. community_buy_requirements — the RFQ / spot exchange feed
-- ===========================================================================

INSERT INTO public.community_buy_requirements (
  id, group_id, buyer_name, company, requirement, location,
  target_price, quantity_tons, created_at
) VALUES
  ('b4000000-0000-4000-8000-000000000001', 'cg_buyers',
   'Subhash Guha', 'Guha Infrastructure Ltd',
   'Need 32 MT Fe 550D TMT 16mm and 12mm mixed for pile foundation at Dankuni site.',
   'Dankuni, Howrah', '₹58,500/MT Delivered', 32, now() - interval '45 minutes'),

  ('b4000000-0000-4000-8000-000000000002', 'cg_buyers',
   'Amit Jhunjhunwala', 'Jhunjhunwala Roofing Solutions',
   'Urgent requirement of 18 MT PPGL Profile Sheets 0.47mm AZ150 (Castle Blue) for a PEB roof.',
   'Barasat, 24 Parganas', '₹77,000/MT Ex-Yard', 18, now() - interval '3 hours'),

  ('b4000000-0000-4000-8000-000000000003', 'cg_buyers',
   'Sanjay Burman', 'Bengal Roofing Solutions',
   '25 MT GI Sheets 80 GSM 0.60mm (IS 277) for godown roofing, mill MTC required.',
   'Howrah, West Bengal', '₹68,500/MT Delivery at Howrah', 25, now() - interval '6 hours'),

  ('b4000000-0000-4000-8000-000000000004', 'cg_buyers',
   'Prakash Yadav', 'Eastern Infra Projects',
   '12 MT MS Angles 50x50x6 and MS Channels 100x50 (IS 2062 E250) for structural fabrication.',
   'Kolkata, West Bengal', '₹56,000/MT Ex-Burrabazar', 12, now() - interval '1 day'),

  ('b4000000-0000-4000-8000-000000000005', 'cg_buyers',
   'Rakesh Tiwari', 'Durgapur PEB Works',
   '40 MT HR Coil 2.5mm x 1250mm IS 2062 E250 for a profile forming line, monthly repeat.',
   'Durgapur, West Bengal', '₹54,200/MT Ex-Mill', 40, now() - interval '1 day 8 hours')
ON CONFLICT (id) DO NOTHING;

-- ===========================================================================
-- 6. community_logistics_updates — freight and yard loading ticker
-- ===========================================================================

INSERT INTO public.community_logistics_updates (
  id, route, vehicle_type, rate_per_mt, availability, created_at
) VALUES
  ('b5000000-0000-4000-8000-000000000001',
   'Burrabazar Yard → Dankuni Site', '10-Wheel Heavy Truck (16 MT)',
   '₹2,100 / MT', 'Immediate (12 trucks ready)', now() - interval '30 minutes'),

  ('b5000000-0000-4000-8000-000000000002',
   'Kalinganagar Mill → Burrabazar Godown', 'Multi-Axle Trailer (25 MT)',
   '₹1,850 / MT', 'Available tomorrow morning', now() - interval '2 hours'),

  ('b5000000-0000-4000-8000-000000000003',
   'Durgapur (SRMB/SEL) → Kolkata Burrabazar', 'Multi-Axle Trailer (25 MT)',
   '₹1,650 / MT', 'Immediate (8 trailers)', now() - interval '4 hours'),

  ('b5000000-0000-4000-8000-000000000004',
   'Howrah Works (Jindal) → Barasat PEB Site', '12-Wheel Truck (20 MT)',
   '₹1,950 / MT', 'Same-day loading', now() - interval '6 hours'),

  ('b5000000-0000-4000-8000-000000000005',
   'Haldia Port → Durgapur Mandi', 'Container Trailer (30 MT)',
   '₹2,350 / MT', '2 to 3 days lead', now() - interval '8 hours')
ON CONFLICT (id) DO NOTHING;

COMMIT;
