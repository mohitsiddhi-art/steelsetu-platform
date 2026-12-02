'use server';

import {
  getMyQualityClaims,
  submitQualityClaim,
  type AgainstEntityType,
  type IssueCategory,
  type MyClaimsView,
  type ReporterRole,
} from '@/services/qualityService';

/**
 * Quality-claim submission & status — the public-facing side of the ledger.
 *
 * Submission is open to anyone (the table's public INSERT policy is the
 * authority) and attributing the claim to the signed-in buyer's profile is
 * done HERE, from the verified session, never from the request body. Status
 * reads return only the caller's own claims, via the owner-read RLS policy.
 */

export interface QualityClaimResult {
  ok: boolean;
  claimRef?: string;
  field?: string;
  error?: string;
}

export interface MyClaimsResult extends MyClaimsView {
  ok: boolean;
}

const ENTITY_TYPES: AgainstEntityType[] = ['brand_mill', 'distributor', 'wholesaler', 'dealer', 'retailer'];
const REPORTER_ROLES: ReporterRole[] = ['contractor', 'wholesaler', 'distributor', 'retailer'];
const ISSUE_CATEGORIES: IssueCategory[] = [
  'under_gauge_thickness',
  'weight_shortage_kanta',
  'seconds_mixed_for_prime',
  'coating_rust_defect',
  'transit_damage',
  'advance_payment_delay',
  'mtc_mismatch',
];

const LIMITS = { nameMax: 140, invoiceMax: 80, specMax: 300, descMin: 20, descMax: 2000 } as const;

export interface QualityClaimFormInput {
  againstEntityType: string;
  againstEntityName: string;
  reporterRole: string;
  issueCategory: string;
  invoiceOrBatchNo: string;
  description: string;
  measuredVsBilledSpec?: string;
  supplierId?: string | null;
  rfqReferenceId?: string | null;
}

function clean(text: string | undefined): string {
  return (text ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function submitQualityClaimAction(
  input: QualityClaimFormInput
): Promise<QualityClaimResult> {
  if (!ENTITY_TYPES.includes(input.againstEntityType as AgainstEntityType)) {
    return { ok: false, field: 'againstEntityType', error: 'Choose a valid counterparty type.' };
  }
  if (!REPORTER_ROLES.includes(input.reporterRole as ReporterRole)) {
    return { ok: false, field: 'reporterRole', error: 'Choose your role.' };
  }
  if (!ISSUE_CATEGORIES.includes(input.issueCategory as IssueCategory)) {
    return { ok: false, field: 'issueCategory', error: 'Choose an issue category.' };
  }

  const againstEntityName = clean(input.againstEntityName);
  const invoiceOrBatchNo = clean(input.invoiceOrBatchNo);
  const description = clean(input.description);
  const spec = clean(input.measuredVsBilledSpec);

  if (againstEntityName.length < 2) {
    return { ok: false, field: 'againstEntityName', error: 'Enter the counterparty name.' };
  }
  if (againstEntityName.length > LIMITS.nameMax) {
    return { ok: false, field: 'againstEntityName', error: 'Counterparty name is too long.' };
  }
  if (!invoiceOrBatchNo) {
    return { ok: false, field: 'invoiceOrBatchNo', error: 'Invoice or batch number is required.' };
  }
  if (invoiceOrBatchNo.length > LIMITS.invoiceMax) {
    return { ok: false, field: 'invoiceOrBatchNo', error: 'Invoice/batch number is too long.' };
  }
  if (description.length < LIMITS.descMin) {
    return { ok: false, field: 'description', error: `Please describe the issue (at least ${LIMITS.descMin} characters).` };
  }
  if (description.length > LIMITS.descMax) {
    return { ok: false, field: 'description', error: `Description is too long (max ${LIMITS.descMax} characters).` };
  }
  if (spec.length > LIMITS.specMax) {
    return { ok: false, field: 'measuredVsBilledSpec', error: 'Spec comparison is too long.' };
  }

  const receipt = await submitQualityClaim({
    againstEntityType: input.againstEntityType as AgainstEntityType,
    againstEntityName,
    reporterRole: input.reporterRole as ReporterRole,
    issueCategory: input.issueCategory as IssueCategory,
    invoiceOrBatchNo,
    description,
    measuredVsBilledSpec: spec || undefined,
    supplierId: input.supplierId ?? null,
    rfqReferenceId: input.rfqReferenceId ?? null,
  });

  if (!receipt) {
    return { ok: false, error: 'Could not record the claim right now. Please try again.' };
  }

  return { ok: true, claimRef: receipt.claimRef };
}

/** The caller's own claims (owner-read), or `signedIn: false` when anonymous. */
export async function getMyQualityClaimsAction(): Promise<MyClaimsResult> {
  const view = await getMyQualityClaims();
  return { ok: true, ...view };
}
