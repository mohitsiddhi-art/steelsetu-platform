-- 20261122_006_phase1_community_trust.sql
-- Phase 1 — Community & Trust backend.
--
-- ADDITIVE ONLY. Creates the community Q&A + upvote layer, the remaining
-- community feed tables (buy requirements, logistics updates, polls), the
-- supplier trust / badge layer, and the complaint desk. No existing table is
-- altered and nothing is dropped — the live catalogue, `community_groups`,
-- `rfq_inquiries`, `user_profiles` and `suppliers` rows are all untouched.
--
-- Compatibility with the live schema (verified against project
-- uhxdnvuagwxwedlbwavm before writing this file):
--   * community_groups (id text, slug)     -> *_questions.group_id / group refs
--   * suppliers        (id text)           -> trust + complaint FKs
--   * user_profiles    (id uuid, user_id)  -> owner policies
--   * auth.users       (id uuid)           -> owner columns
--   * rfq_inquiries    (id text default, reference_id unique)
--                                          -> complaints.rfq_reference_id (loose)
--
-- NOTE: migrations 004 and 005 exist in the repo but are NOT yet applied to
-- the live database. Nothing here depends on them, so this migration applies
-- cleanly either way.
--
-- Access model (matches the conventions already in migrations 002 and 003):
--   * Public read   — feed, Q&A and trust content is visible to everyone, so
--                     the signed-out community page renders from the DB.
--   * Owner write   — a signed-in user writes rows attributed to auth.uid().
--   * Public insert — complaint submissions, poll votes and question upvotes
--                     must work for a signed-out visitor, exactly like the
--                     public RFQ form (migration 002).
--   * Staff read    — anything carrying contact data (complaints) is readable
--                     only by staff, via the `app_metadata.staff` claim.
--
-- Every statement is idempotent (IF NOT EXISTS / DROP ... IF EXISTS), so
-- re-running the migration is safe.

BEGIN;

-- ===========================================================================
-- 1. community_questions — the technical Q&A thread root
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.community_questions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id           text REFERENCES public.community_groups (id) ON DELETE SET NULL,
  user_id            uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  author_name        text NOT NULL,
  company            text,
  title              text NOT NULL,
  content            text NOT NULL,
  standard_ref       text,
  is_verified_answer boolean NOT NULL DEFAULT false,
  upvotes            integer NOT NULL DEFAULT 0,
  replies_count      integer NOT NULL DEFAULT 0,
  is_active          boolean NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_questions_group_idx   ON public.community_questions (group_id);
CREATE INDEX IF NOT EXISTS community_questions_user_idx    ON public.community_questions (user_id);
CREATE INDEX IF NOT EXISTS community_questions_created_idx ON public.community_questions (created_at DESC);

-- ===========================================================================
-- 2. community_answers — threaded replies to a question
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.community_answers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.community_questions (id) ON DELETE CASCADE,
  user_id     uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  author_name text NOT NULL,
  company     text,
  content     text NOT NULL,
  upvotes     integer NOT NULL DEFAULT 0,
  is_verified boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_answers_question_idx ON public.community_answers (question_id);
CREATE INDEX IF NOT EXISTS community_answers_user_idx     ON public.community_answers (user_id);

-- ===========================================================================
-- 3. community_upvotes — one row per vote, drives the denormalised counters
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.community_upvotes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid REFERENCES public.community_questions (id) ON DELETE CASCADE,
  answer_id   uuid REFERENCES public.community_answers (id) ON DELETE CASCADE,
  user_id     uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_upvotes_target_check CHECK (question_id IS NOT NULL OR answer_id IS NOT NULL)
);

-- A signed-in user may upvote a given target only once. Anonymous votes
-- (user_id IS NULL) are not deduplicated — the public feed has no identity.
CREATE UNIQUE INDEX IF NOT EXISTS community_upvotes_question_user_uidx
  ON public.community_upvotes (question_id, user_id)
  WHERE question_id IS NOT NULL AND user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS community_upvotes_answer_user_uidx
  ON public.community_upvotes (answer_id, user_id)
  WHERE answer_id IS NOT NULL AND user_id IS NOT NULL;

-- ===========================================================================
-- 4. community_buy_requirements — the RFQ / spot exchange feed
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.community_buy_requirements (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id      text REFERENCES public.community_groups (id) ON DELETE SET NULL,
  user_id       uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  buyer_name    text NOT NULL,
  company       text NOT NULL,
  requirement   text NOT NULL,
  location      text,
  target_price  text,
  quantity_tons numeric,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_buy_requirements_created_idx ON public.community_buy_requirements (created_at DESC);
CREATE INDEX IF NOT EXISTS community_buy_requirements_group_idx   ON public.community_buy_requirements (group_id);

-- ===========================================================================
-- 5. community_logistics_updates — freight & yard loading ticker
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.community_logistics_updates (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  route        text NOT NULL,
  vehicle_type text NOT NULL,
  rate_per_mt  text,
  availability text,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_logistics_updates_created_idx ON public.community_logistics_updates (created_at DESC);

-- ===========================================================================
-- 6. community_polls + votes — mandi sentiment poll
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.community_polls (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id    text REFERENCES public.community_groups (id) ON DELETE SET NULL,
  question    text NOT NULL,
  -- [{"id":"opt-1","text":"Bullish","votes":0}, ...]
  options     jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_votes integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.community_poll_votes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id    uuid NOT NULL REFERENCES public.community_polls (id) ON DELETE CASCADE,
  option_id  text NOT NULL,
  user_id    uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS community_poll_votes_poll_user_uidx
  ON public.community_poll_votes (poll_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS community_poll_votes_poll_idx ON public.community_poll_votes (poll_id);

-- ===========================================================================
-- 7. supplier_trust_scores — the trust scoreboard (one row per supplier)
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.supplier_trust_scores (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id          text NOT NULL UNIQUE REFERENCES public.suppliers (id) ON DELETE CASCADE,
  trust_score          numeric NOT NULL DEFAULT 0,
  verification_status  text NOT NULL DEFAULT 'unverified',
  tier                 text NOT NULL DEFAULT 'bronze',
  response_rate_pct    numeric NOT NULL DEFAULT 0,
  on_time_delivery_pct numeric NOT NULL DEFAULT 0,
  complaint_count      integer NOT NULL DEFAULT 0,
  order_count          integer NOT NULL DEFAULT 0,
  last_computed_at     timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_trust_score_range CHECK (trust_score >= 0 AND trust_score <= 100),
  CONSTRAINT supplier_trust_status_check
    CHECK (verification_status IN ('unverified', 'pending', 'verified', 'suspended')),
  CONSTRAINT supplier_trust_tier_check
    CHECK (tier IN ('bronze', 'silver', 'gold', 'platinum'))
);

CREATE INDEX IF NOT EXISTS supplier_trust_scores_score_idx  ON public.supplier_trust_scores (trust_score DESC);
CREATE INDEX IF NOT EXISTS supplier_trust_scores_status_idx ON public.supplier_trust_scores (verification_status);

-- ===========================================================================
-- 8. trust_badges (catalogue) + supplier_badges (awards)
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.trust_badges (
  code         text PRIMARY KEY,
  label        text NOT NULL,
  description  text,
  min_score    numeric NOT NULL DEFAULT 0,
  accent_color text NOT NULL DEFAULT '#2563EB',
  sort_order   integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.supplier_badges (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id text NOT NULL REFERENCES public.suppliers (id) ON DELETE CASCADE,
  badge_code  text NOT NULL REFERENCES public.trust_badges (code) ON DELETE CASCADE,
  awarded_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_badges_unique UNIQUE (supplier_id, badge_code)
);

CREATE INDEX IF NOT EXISTS supplier_badges_supplier_idx ON public.supplier_badges (supplier_id);

-- ===========================================================================
-- 9. complaints — the public dispute / grievance desk
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.complaints (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_ref       text NOT NULL UNIQUE,
  user_id             uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  buyer_name          text NOT NULL,
  mobile              text NOT NULL,
  invoice_no          text,
  against_entity_type text,
  against_entity_name text,
  supplier_id         text REFERENCES public.suppliers (id) ON DELETE SET NULL,
  rfq_reference_id    text,
  discrepancy_type    text NOT NULL,
  description         text NOT NULL,
  status              text NOT NULL DEFAULT 'open',
  resolution_status   text NOT NULL DEFAULT 'pending',
  whatsapp_sent       boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT complaints_ref_format CHECK (complaint_ref ~ '^CMP-[A-Z0-9]{5,}$'),
  CONSTRAINT complaints_status_check
    CHECK (status IN ('open', 'under_review', 'resolved', 'rejected')),
  CONSTRAINT complaints_resolution_check
    CHECK (resolution_status IN ('pending', 'settled', 'rejected'))
);

CREATE INDEX IF NOT EXISTS complaints_supplier_idx  ON public.complaints (supplier_id);
CREATE INDEX IF NOT EXISTS complaints_user_idx      ON public.complaints (user_id);
CREATE INDEX IF NOT EXISTS complaints_status_idx    ON public.complaints (status);
CREATE INDEX IF NOT EXISTS complaints_created_idx   ON public.complaints (created_at DESC);

-- ===========================================================================
-- 10. Counter triggers — keep the denormalised counts in sync
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.community_upvote_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.question_id IS NOT NULL THEN
      UPDATE public.community_questions SET upvotes = upvotes + 1 WHERE id = NEW.question_id;
    END IF;
    IF NEW.answer_id IS NOT NULL THEN
      UPDATE public.community_answers SET upvotes = upvotes + 1 WHERE id = NEW.answer_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.question_id IS NOT NULL THEN
      UPDATE public.community_questions SET upvotes = GREATEST(upvotes - 1, 0) WHERE id = OLD.question_id;
    END IF;
    IF OLD.answer_id IS NOT NULL THEN
      UPDATE public.community_answers SET upvotes = GREATEST(upvotes - 1, 0) WHERE id = OLD.answer_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS community_upvotes_count_trg ON public.community_upvotes;
CREATE TRIGGER community_upvotes_count_trg
  AFTER INSERT OR DELETE ON public.community_upvotes
  FOR EACH ROW EXECUTE FUNCTION public.community_upvote_count();

CREATE OR REPLACE FUNCTION public.community_answer_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.community_questions SET replies_count = replies_count + 1 WHERE id = NEW.question_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.community_questions SET replies_count = GREATEST(replies_count - 1, 0) WHERE id = OLD.question_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS community_answers_count_trg ON public.community_answers;
CREATE TRIGGER community_answers_count_trg
  AFTER INSERT OR DELETE ON public.community_answers
  FOR EACH ROW EXECUTE FUNCTION public.community_answer_count();

CREATE OR REPLACE FUNCTION public.community_poll_vote_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.community_polls SET total_votes = total_votes + 1 WHERE id = NEW.poll_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.community_polls SET total_votes = GREATEST(total_votes - 1, 0) WHERE id = OLD.poll_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS community_poll_votes_count_trg ON public.community_poll_votes;
CREATE TRIGGER community_poll_votes_count_trg
  AFTER INSERT OR DELETE ON public.community_poll_votes
  FOR EACH ROW EXECUTE FUNCTION public.community_poll_vote_count();

-- ===========================================================================
-- 11. Row Level Security
-- ===========================================================================

ALTER TABLE public.community_questions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_answers           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_upvotes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_buy_requirements  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_logistics_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_polls             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_poll_votes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_trust_scores       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trust_badges                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_badges             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints                  ENABLE ROW LEVEL SECURITY;

-- --- Public read policies -------------------------------------------------

DROP POLICY IF EXISTS "Public read on community_questions" ON public.community_questions;
CREATE POLICY "Public read on community_questions" ON public.community_questions
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on community_answers" ON public.community_answers;
CREATE POLICY "Public read on community_answers" ON public.community_answers
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on community_buy_requirements" ON public.community_buy_requirements;
CREATE POLICY "Public read on community_buy_requirements" ON public.community_buy_requirements
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on community_logistics_updates" ON public.community_logistics_updates;
CREATE POLICY "Public read on community_logistics_updates" ON public.community_logistics_updates
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on community_polls" ON public.community_polls;
CREATE POLICY "Public read on community_polls" ON public.community_polls
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on community_poll_votes" ON public.community_poll_votes;
CREATE POLICY "Public read on community_poll_votes" ON public.community_poll_votes
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on supplier_trust_scores" ON public.supplier_trust_scores;
CREATE POLICY "Public read on supplier_trust_scores" ON public.supplier_trust_scores
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on trust_badges" ON public.trust_badges;
CREATE POLICY "Public read on trust_badges" ON public.trust_badges
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read on supplier_badges" ON public.supplier_badges;
CREATE POLICY "Public read on supplier_badges" ON public.supplier_badges
  FOR SELECT TO public USING (true);

-- --- Owner-scoped writes --------------------------------------------------
-- A signed-in user writes rows attributed to their own auth uid.

DROP POLICY IF EXISTS "Owner insert on community_questions" ON public.community_questions;
CREATE POLICY "Owner insert on community_questions" ON public.community_questions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Owner update on community_questions" ON public.community_questions;
CREATE POLICY "Owner update on community_questions" ON public.community_questions
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Owner insert on community_answers" ON public.community_answers;
CREATE POLICY "Owner insert on community_answers" ON public.community_answers
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Owner insert on community_buy_requirements" ON public.community_buy_requirements;
CREATE POLICY "Owner insert on community_buy_requirements" ON public.community_buy_requirements
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Owner insert on community_logistics_updates" ON public.community_logistics_updates;
CREATE POLICY "Owner insert on community_logistics_updates" ON public.community_logistics_updates
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- --- Public insert policies ----------------------------------------------
-- The signed-out community page can upvote and vote; the staff-only data
-- (complaints) can be filed by anyone but read by no one without a session.

DROP POLICY IF EXISTS "Public insert on community_upvotes" ON public.community_upvotes;
CREATE POLICY "Public insert on community_upvotes" ON public.community_upvotes
  FOR INSERT TO public
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS "Public insert on community_poll_votes" ON public.community_poll_votes;
CREATE POLICY "Public insert on community_poll_votes" ON public.community_poll_votes
  FOR INSERT TO public
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS "Public insert on complaints" ON public.complaints;
CREATE POLICY "Public insert on complaints" ON public.complaints
  FOR INSERT TO public
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

-- --- Complaint reads: owner + staff only ---------------------------------

DROP POLICY IF EXISTS "Owner read on complaints" ON public.complaints;
CREATE POLICY "Owner read on complaints" ON public.complaints
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Staff read on complaints" ON public.complaints;
CREATE POLICY "Staff read on complaints" ON public.complaints
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- ===========================================================================
-- 12. Trim the blanket grants (principle of least privilege)
-- ===========================================================================

-- Public feed / Q&A / trust content: read only for clients.
REVOKE ALL ON public.community_questions         FROM anon, authenticated;
GRANT SELECT ON public.community_questions         TO anon, authenticated;
REVOKE ALL ON public.community_answers           FROM anon, authenticated;
GRANT SELECT ON public.community_answers           TO anon, authenticated;
REVOKE ALL ON public.community_buy_requirements  FROM anon, authenticated;
GRANT SELECT ON public.community_buy_requirements  TO anon, authenticated;
REVOKE ALL ON public.community_logistics_updates FROM anon, authenticated;
GRANT SELECT ON public.community_logistics_updates TO anon, authenticated;
REVOKE ALL ON public.community_polls             FROM anon, authenticated;
GRANT SELECT ON public.community_polls             TO anon, authenticated;
REVOKE ALL ON public.community_poll_votes        FROM anon, authenticated;
GRANT SELECT, INSERT ON public.community_poll_votes TO anon, authenticated;
REVOKE ALL ON public.supplier_trust_scores       FROM anon, authenticated;
GRANT SELECT ON public.supplier_trust_scores       TO anon, authenticated;
REVOKE ALL ON public.trust_badges                FROM anon, authenticated;
GRANT SELECT ON public.trust_badges                TO anon, authenticated;
REVOKE ALL ON public.supplier_badges             FROM anon, authenticated;
GRANT SELECT ON public.supplier_badges             TO anon, authenticated;

-- Upvotes: everyone may insert (subject to RLS); only authenticated may
-- manage their own row's lifetime where RLS allows.
REVOKE ALL ON public.community_upvotes FROM anon, authenticated;
GRANT SELECT, INSERT ON public.community_upvotes TO anon, authenticated;

-- Owner-authored feed content: signed-in users create their own rows.
REVOKE ALL ON public.community_questions FROM anon, authenticated;
GRANT SELECT ON public.community_questions TO anon;
GRANT SELECT, INSERT, UPDATE ON public.community_questions TO authenticated;

REVOKE ALL ON public.community_answers FROM anon, authenticated;
GRANT SELECT ON public.community_answers TO anon;
GRANT SELECT, INSERT ON public.community_answers TO authenticated;

REVOKE ALL ON public.community_buy_requirements FROM anon, authenticated;
GRANT SELECT ON public.community_buy_requirements TO anon;
GRANT SELECT, INSERT ON public.community_buy_requirements TO authenticated;

REVOKE ALL ON public.community_logistics_updates FROM anon, authenticated;
GRANT SELECT ON public.community_logistics_updates TO anon;
GRANT SELECT, INSERT ON public.community_logistics_updates TO authenticated;

-- Complaints: anyone may file, only owner/staff (via RLS) may read.
REVOKE ALL ON public.complaints FROM anon, authenticated;
GRANT INSERT ON public.complaints TO anon;
GRANT SELECT, INSERT ON public.complaints TO authenticated;

-- ===========================================================================
-- 13. Seed the trust-badge catalogue (idempotent)
-- ===========================================================================

INSERT INTO public.trust_badges (code, label, description, min_score, accent_color, sort_order) VALUES
  ('verified_gst',     'Verified GST',      'GSTIN verified against the GST portal',                        60, '#2563EB', 10),
  ('trusted_supplier', 'Trusted Supplier',  'Consistent on-time delivery track record',                     80, '#059669', 20),
  ('mill_certified',   'Mill Certified',    'Direct mill authorisation with MTC on every dispatch',         90, '#D97706', 30),
  ('zero_dispute',     'Zero Dispute',      'No upheld quality dispute in the last 12 months',              95, '#7C3AED', 40)
ON CONFLICT (code) DO UPDATE
  SET label        = EXCLUDED.label,
      description  = EXCLUDED.description,
      min_score    = EXCLUDED.min_score,
      accent_color = EXCLUDED.accent_color,
      sort_order   = EXCLUDED.sort_order;

-- Seed one active sentiment poll so the community page has a live widget.
-- Idempotent: the fixed id makes a re-run a no-op.
INSERT INTO public.community_polls (id, question, options, total_votes, is_active)
VALUES (
  'a1000000-0000-4000-8000-000000000001',
  'Where do you see TMT 12mm Fe 500D prices heading next week in Burrabazar?',
  '[{"id":"opt-1","text":"Bullish (+₹500/MT due to mill scrap hike)","votes":0},
    {"id":"opt-2","text":"Range-bound / Consolidate at current levels","votes":0},
    {"id":"opt-3","text":"Bearish Correction (demand softening)","votes":0}]'::jsonb,
  0,
  true
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
