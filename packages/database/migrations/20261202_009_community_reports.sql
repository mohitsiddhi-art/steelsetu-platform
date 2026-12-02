-- 20261202_009_community_reports.sql
-- Basic abuse-report intake for community content.
--
-- ADDITIVE ONLY. Creates one new table (`community_reports`); no existing
-- table, column, policy or grant is touched, and no row is modified.
--
-- Reports are PRIVATE: anyone may file one (so the public feed can be
-- moderated), but only staff can read them back — there is no public SELECT
-- policy, exactly like `complaints`.
--
-- Access model (matches migrations 002 / 006 / 008):
--   * anon          → INSERT only (a signed-out visitor may report)
--   * authenticated → INSERT (reporter attributed to auth.uid() when signed in)
--   * staff         → read every report via the app_metadata.staff claim

BEGIN;

CREATE TABLE IF NOT EXISTS public.community_reports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  target_type      text NOT NULL,
  target_id        uuid NOT NULL,
  reason           text NOT NULL,
  details          text,
  status           text NOT NULL DEFAULT 'open',
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_reports_target_check
    CHECK (target_type IN ('question', 'answer', 'buy_requirement', 'logistics_update')),
  CONSTRAINT community_reports_status_check
    CHECK (status IN ('open', 'reviewed', 'dismissed'))
);

CREATE INDEX IF NOT EXISTS community_reports_target_idx
  ON public.community_reports (target_type, target_id);
CREATE INDEX IF NOT EXISTS community_reports_status_idx
  ON public.community_reports (status, created_at DESC);

ALTER TABLE public.community_reports ENABLE ROW LEVEL SECURITY;

-- Anyone may file a report. A signed-out report carries a NULL reporter; a
-- signed-in report is attributed to the caller and nobody else.
DROP POLICY IF EXISTS "Public insert on community_reports" ON public.community_reports;
CREATE POLICY "Public insert on community_reports" ON public.community_reports
  FOR INSERT TO public
  WITH CHECK (reporter_user_id IS NULL OR reporter_user_id = auth.uid());

-- Staff read every report. There is deliberately no public SELECT policy.
DROP POLICY IF EXISTS "Staff read on community_reports" ON public.community_reports;
CREATE POLICY "Staff read on community_reports" ON public.community_reports
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

REVOKE ALL ON public.community_reports FROM anon, authenticated;
GRANT INSERT ON public.community_reports TO anon;
GRANT SELECT, INSERT ON public.community_reports TO authenticated;

COMMIT;
