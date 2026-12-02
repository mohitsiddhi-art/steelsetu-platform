'use server';

import { getStaffIdentity } from '@/services/authService';
import {
  setBuyRequirementActive,
  setQuestionActive,
  updateComplaintStatus,
  updateQualityClaimStatus,
  updateReportStatus,
  type ComplaintStatus,
  type ReportStatus,
} from '@/services/moderationService';

/**
 * Staff-only moderation writes.
 *
 * Every action re-verifies the **Supabase** staff identity
 * (`app_metadata.staff = true`) from the verified JWT before touching the
 * database, and the underlying RLS UPDATE policies enforce the same rule a
 * second time. The env-credential `/admin` cookie is a separate lock handled
 * by the proxy and the page; it does not authorize these writes on its own.
 */

export interface ModerationActionResult {
  ok: boolean;
  error?: string;
}

const COMPLAINT_STATUSES: ComplaintStatus[] = ['open', 'under_review', 'resolved', 'rejected'];
const REPORT_STATUSES: ReportStatus[] = ['open', 'reviewed', 'dismissed'];

async function isStaff(): Promise<boolean> {
  return (await getStaffIdentity()) !== null;
}

function denied(): ModerationActionResult {
  return { ok: false, error: 'Not authorised. Staff sign-in required.' };
}

export async function setComplaintStatusAction(
  id: string,
  status: string,
  resolutionStatus?: string
): Promise<ModerationActionResult> {
  if (!(await isStaff())) return denied();
  if (!COMPLAINT_STATUSES.includes(status as ComplaintStatus)) {
    return { ok: false, error: 'Invalid complaint status.' };
  }
  const ok = await updateComplaintStatus(id, status as ComplaintStatus, resolutionStatus);
  return ok ? { ok: true } : { ok: false, error: 'Update failed.' };
}

export async function setReportStatusAction(
  id: string,
  status: string
): Promise<ModerationActionResult> {
  if (!(await isStaff())) return denied();
  if (!REPORT_STATUSES.includes(status as ReportStatus)) {
    return { ok: false, error: 'Invalid report status.' };
  }
  const ok = await updateReportStatus(id, status as ReportStatus);
  return ok ? { ok: true } : { ok: false, error: 'Update failed.' };
}

export async function setQualityClaimStatusAction(
  id: string,
  resolutionStatus: string,
  isVerifiedOriginal?: boolean
): Promise<ModerationActionResult> {
  if (!(await isStaff())) return denied();
  if (!resolutionStatus) return { ok: false, error: 'Resolution status is required.' };
  const ok = await updateQualityClaimStatus(id, resolutionStatus, isVerifiedOriginal);
  return ok ? { ok: true } : { ok: false, error: 'Update failed.' };
}

export async function setQuestionActiveAction(
  id: string,
  isActive: boolean
): Promise<ModerationActionResult> {
  if (!(await isStaff())) return denied();
  const ok = await setQuestionActive(id, isActive);
  return ok ? { ok: true } : { ok: false, error: 'Update failed.' };
}

export async function setBuyRequirementActiveAction(
  id: string,
  isActive: boolean
): Promise<ModerationActionResult> {
  if (!(await isStaff())) return denied();
  const ok = await setBuyRequirementActive(id, isActive);
  return ok ? { ok: true } : { ok: false, error: 'Update failed.' };
}
