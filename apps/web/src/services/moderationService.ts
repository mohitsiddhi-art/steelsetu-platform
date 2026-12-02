import { createSupabaseServerClient } from '@/lib/supabaseServer';
import type { Database } from '@/types/supabase';

/**
 * Moderation & Reports Triage data access — staff only.
 *
 * Every call uses a **session-bound** client, so PostgREST evaluates the
 * query as the signed-in `authenticated` role. The tables here have
 * staff-scoped SELECT/UPDATE policies (`app_metadata.staff = true`), so a
 * non-staff session gets an empty read and a rejected write — the database,
 * not this module, is the authority.
 *
 * Reads return reporter/contact details (complaint mobile, report reporter),
 * which is why they must only ever be rendered inside the staff-guarded
 * `/admin/moderation` page.
 */

type ComplaintRow = Database['public']['Tables']['complaints']['Row'];
type ReportRow = Database['public']['Tables']['community_reports']['Row'];
type ClaimRow = Database['public']['Tables']['quality_claims']['Row'];
type QuestionRow = Database['public']['Tables']['community_questions']['Row'];
type BuyRow = Database['public']['Tables']['community_buy_requirements']['Row'];

export type ComplaintStatus = 'open' | 'under_review' | 'resolved' | 'rejected';
export type ReportStatus = 'open' | 'reviewed' | 'dismissed';

export interface ModerationComplaint {
  id: string;
  complaintRef: string;
  buyerName: string;
  mobile: string;
  invoiceNo: string | null;
  againstEntityName: string | null;
  againstEntityType: string | null;
  rfqReferenceId: string | null;
  discrepancyType: string;
  description: string;
  status: string;
  resolutionStatus: string;
  createdAt: string;
}

export interface ModerationReport {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  status: string;
  reporterUserId: string | null;
  createdAt: string;
}

export interface ModerationClaim {
  id: string;
  claimRef: string;
  againstEntityName: string;
  issueCategory: string;
  description: string;
  resolutionStatus: string;
  isVerifiedOriginal: boolean;
  createdAt: string;
}

export interface ModerationQuestion {
  id: string;
  title: string;
  author: string;
  company: string | null;
  isActive: boolean;
  repliesCount: number;
  createdAt: string;
}

export interface ModerationBuyRequirement {
  id: string;
  buyerName: string;
  company: string;
  requirement: string;
  isActive: boolean;
  createdAt: string;
}

export interface ModerationQueues {
  complaints: ModerationComplaint[];
  reports: ModerationReport[];
  claims: ModerationClaim[];
  questions: ModerationQuestion[];
  buyRequirements: ModerationBuyRequirement[];
}

function toComplaint(row: ComplaintRow): ModerationComplaint {
  return {
    id: row.id,
    complaintRef: row.complaint_ref,
    buyerName: row.buyer_name,
    mobile: row.mobile,
    invoiceNo: row.invoice_no,
    againstEntityName: row.against_entity_name,
    againstEntityType: row.against_entity_type,
    rfqReferenceId: row.rfq_reference_id,
    discrepancyType: row.discrepancy_type,
    description: row.description,
    status: row.status,
    resolutionStatus: row.resolution_status,
    createdAt: row.created_at,
  };
}

function toReport(row: ReportRow): ModerationReport {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    details: row.details,
    status: row.status,
    reporterUserId: row.reporter_user_id,
    createdAt: row.created_at,
  };
}

function toClaim(row: ClaimRow): ModerationClaim {
  return {
    id: row.id,
    claimRef: row.claim_ref,
    againstEntityName: row.against_entity_name,
    issueCategory: row.issue_category,
    description: row.description,
    resolutionStatus: row.resolution_status,
    isVerifiedOriginal: row.is_verified_original,
    createdAt: row.created_at,
  };
}

function toQuestion(row: QuestionRow): ModerationQuestion {
  return {
    id: row.id,
    title: row.title,
    author: row.author_name,
    company: row.company,
    isActive: row.is_active,
    repliesCount: row.replies_count,
    createdAt: row.created_at,
  };
}

function toBuy(row: BuyRow): ModerationBuyRequirement {
  return {
    id: row.id,
    buyerName: row.buyer_name,
    company: row.company,
    requirement: row.requirement,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

/** Every moderation queue, newest first. Empty for a non-staff session. */
export async function getModerationQueues(): Promise<ModerationQueues> {
  const supabase = await createSupabaseServerClient();

  const [complaints, reports, claims, questions, buys] = await Promise.all([
    supabase.from('complaints').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('community_reports').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('quality_claims').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('community_questions').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('community_buy_requirements').select('*').order('created_at', { ascending: false }).limit(100),
  ]);

  for (const [label, result] of [
    ['complaints', complaints],
    ['community_reports', reports],
    ['quality_claims', claims],
    ['community_questions', questions],
    ['community_buy_requirements', buys],
  ] as const) {
    if (result.error) console.error(`[moderationService] ${label} read failed:`, result.error.message);
  }

  return {
    complaints: (complaints.data ?? []).map(toComplaint),
    reports: (reports.data ?? []).map(toReport),
    claims: (claims.data ?? []).map(toClaim),
    questions: (questions.data ?? []).map(toQuestion),
    buyRequirements: (buys.data ?? []).map(toBuy),
  };
}

// ===========================================================================
// Status updates (staff RLS enforces authorisation; column grants scope it)
// ===========================================================================

export async function updateComplaintStatus(
  id: string,
  status: ComplaintStatus,
  resolutionStatus?: string
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const patch: Database['public']['Tables']['complaints']['Update'] = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (resolutionStatus) patch.resolution_status = resolutionStatus;

  const { error } = await supabase.from('complaints').update(patch).eq('id', id);
  if (error) {
    console.error('[moderationService] updateComplaintStatus failed:', error.message);
    return false;
  }
  return true;
}

export async function updateReportStatus(id: string, status: ReportStatus): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('community_reports').update({ status }).eq('id', id);
  if (error) {
    console.error('[moderationService] updateReportStatus failed:', error.message);
    return false;
  }
  return true;
}

export async function updateQualityClaimStatus(
  id: string,
  resolutionStatus: string,
  isVerifiedOriginal?: boolean
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const patch: Database['public']['Tables']['quality_claims']['Update'] = {
    resolution_status: resolutionStatus,
  };
  if (typeof isVerifiedOriginal === 'boolean') patch.is_verified_original = isVerifiedOriginal;

  const { error } = await supabase.from('quality_claims').update(patch).eq('id', id);
  if (error) {
    console.error('[moderationService] updateQualityClaimStatus failed:', error.message);
    return false;
  }
  return true;
}

export async function setQuestionActive(id: string, isActive: boolean): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('community_questions')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) {
    console.error('[moderationService] setQuestionActive failed:', error.message);
    return false;
  }
  return true;
}

export async function setBuyRequirementActive(id: string, isActive: boolean): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('community_buy_requirements')
    .update({ is_active: isActive })
    .eq('id', id);
  if (error) {
    console.error('[moderationService] setBuyRequirementActive failed:', error.message);
    return false;
  }
  return true;
}
