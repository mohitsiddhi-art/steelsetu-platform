import { createSupabaseServerClient } from '@/lib/supabaseServer';
import type { Database } from '@/types/supabase';

/**
 * Quality-claim ledger access.
 *
 * `quality_claims` is deliberately private: its RLS policies allow **public
 * INSERT** (anyone can file a claim) but only **owner-read** (through
 * `user_profiles.user_id = auth.uid()`) and **staff-read**. There is no public
 * SELECT policy, so nothing here can ever surface a claim — or its evidence —
 * on a public page.
 *
 * All writes go through a session-bound client so that a signed-in buyer's
 * claim is attributed to their profile (`user_id`), which is what makes the
 * owner-read policy — and therefore the "my claims / status" view — work.
 * An anonymous claim is stored with `user_id = NULL`: it is still filed and
 * returns a quotable reference, it just cannot be listed back to the filer.
 */

export type QualityClaimRow = Database['public']['Tables']['quality_claims']['Row'];

export type AgainstEntityType =
  | 'brand_mill'
  | 'distributor'
  | 'wholesaler'
  | 'dealer'
  | 'retailer';

export type ReporterRole = 'contractor' | 'wholesaler' | 'distributor' | 'retailer';

export type IssueCategory =
  | 'under_gauge_thickness'
  | 'weight_shortage_kanta'
  | 'seconds_mixed_for_prime'
  | 'coating_rust_defect'
  | 'transit_damage'
  | 'advance_payment_delay'
  | 'mtc_mismatch';

export interface QualityClaimInput {
  againstEntityType: AgainstEntityType;
  againstEntityName: string;
  reporterRole: ReporterRole;
  issueCategory: IssueCategory;
  invoiceOrBatchNo: string;
  description: string;
  measuredVsBilledSpec?: string;
  supplierId?: string | null;
  rfqReferenceId?: string | null;
}

export interface QualityClaimReceipt {
  claimRef: string;
  createdAt: string;
}

export interface MyQualityClaim {
  claimRef: string;
  againstEntityName: string;
  issueCategory: string;
  resolutionStatus: string;
  isVerifiedOriginal: boolean;
  createdAt: string;
  resolvedAt: string | null;
}

export interface MyClaimsView {
  signedIn: boolean;
  claims: MyQualityClaim[];
}

const CLAIM_REF_RE = /^CLM-[A-Z0-9]{5,}$/;

/** `CLM-` + 6 base-36 chars — matches the table's claim_ref CHECK. */
function makeClaimRef(): string {
  const ref = `CLM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  return CLAIM_REF_RE.test(ref) ? ref : 'CLM-00000';
}

/** The signed-in user's `user_profiles.id`, or null when not signed in. */
async function currentProfileId(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
): Promise<string | null> {
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  return profile?.id ?? null;
}

/**
 * File a quality claim. Returns a quotable receipt, or null on failure.
 *
 * No `.select()` is used on purpose: the anon/owner roles have INSERT but no
 * public SELECT on this table, so `INSERT ... RETURNING` would be refused by
 * RLS even though the insert itself is permitted.
 */
export async function submitQualityClaim(
  input: QualityClaimInput
): Promise<QualityClaimReceipt | null> {
  const supabase = await createSupabaseServerClient();
  const profileId = await currentProfileId(supabase);
  const createdAt = new Date().toISOString();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const claimRef = makeClaimRef();

    const { error } = await supabase.from('quality_claims').insert({
      claim_ref: claimRef,
      user_id: profileId,
      against_entity_type: input.againstEntityType,
      against_entity_name: input.againstEntityName.trim(),
      supplier_id: input.supplierId ?? null,
      rfq_reference_id: input.rfqReferenceId?.trim() || null,
      invoice_or_batch_no: input.invoiceOrBatchNo.trim(),
      reporter_role: input.reporterRole,
      issue_category: input.issueCategory,
      measured_vs_billed_spec: input.measuredVsBilledSpec?.trim() || null,
      description: input.description.trim(),
      created_at: createdAt,
    });

    if (!error) return { claimRef, createdAt };
    if (error.code === '23505') continue; // claim_ref collision — retry

    console.error('[qualityService] submitQualityClaim failed:', error.message);
    return null;
  }

  console.error('[qualityService] submitQualityClaim: exhausted ref attempts');
  return null;
}

/**
 * The signed-in buyer's own claims (owner-read RLS). Returns `signedIn: false`
 * for an anonymous visitor so the UI can prompt, rather than implying "none".
 */
export async function getMyQualityClaims(): Promise<MyClaimsView> {
  const supabase = await createSupabaseServerClient();

  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { signedIn: false, claims: [] };

  const { data, error } = await supabase
    .from('quality_claims')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('[qualityService] getMyQualityClaims failed:', error.message);
    return { signedIn: true, claims: [] };
  }

  return {
    signedIn: true,
    claims: (data ?? []).map((row) => ({
      claimRef: row.claim_ref,
      againstEntityName: row.against_entity_name,
      issueCategory: row.issue_category,
      resolutionStatus: row.resolution_status,
      isVerifiedOriginal: row.is_verified_original,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
    })),
  };
}

/**
 * Every claim — staff only. Uses the session-bound client, so the staff-read
 * RLS policy is what returns the rows; a non-staff session gets an empty array.
 */
export async function getQualityClaims(): Promise<QualityClaimRow[]> {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from('quality_claims')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    console.error('[qualityService] getQualityClaims failed:', error.message);
    return [];
  }

  return data ?? [];
}
