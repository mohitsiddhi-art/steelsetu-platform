'use server';

import { createSupabaseServerClient } from '@/lib/supabaseServer';

/**
 * Community write actions — Phase 1.
 *
 * Questions, answers and buy requirements are written to the real Supabase
 * tables (`community_questions`, `community_answers`,
 * `community_buy_requirements`) from Server Actions, not from the browser.
 * Two reasons that matters:
 *
 *   1. The `user_id` is taken from the **verified** session (`getClaims()`),
 *      never from the request body, so a caller cannot file content against
 *      somebody else's account — the RLS owner-insert policy
 *      (`WITH CHECK (user_id = auth.uid())`) then enforces the same rule a
 *      second time in the database.
 *   2. For questions and answers the display name / company are derived from
 *      the signed-in `user_profiles` row, so the byline cannot be spoofed.
 *
 * Counts stay honest: a new question starts at `upvotes = 0` and
 * `replies_count = 0`, and the database trigger maintains `replies_count`
 * from the real `community_answers` rows — no client-supplied counters.
 *
 * Moderation/safety rules applied here:
 *   * required fields with min/max length bounds;
 *   * a cap on the number of links in a post (light anti-spam);
 *   * rows are written `is_active = true`; staff can hide abusive content by
 *     flipping `is_active`, which every public read policy already respects.
 */

export interface CommunityActionResult {
  ok: boolean;
  /** The field the failure belongs to, so the form can highlight it. */
  field?: string;
  /** A short, human-readable English message (community UI is English-only). */
  error?: string;
  /** The created row id, when the write succeeded. */
  id?: string;
}

export interface CommunityIdentity {
  signedIn: boolean;
  authorName: string | null;
  company: string | null;
}

const LIMITS = {
  titleMin: 8,
  titleMax: 160,
  bodyMin: 15,
  bodyMax: 4000,
  standardRefMax: 80,
  companyMax: 120,
  locationMax: 120,
  priceMax: 60,
} as const;

const MAX_LINKS = 2;

function countLinks(text: string): number {
  const matches = text.match(/https?:\/\//gi);
  return matches ? matches.length : 0;
}

/** Trim and collapse runs of blank lines so stored copy stays tidy. */
function clean(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function tooManyLinks(text: string): boolean {
  return countLinks(text) > MAX_LINKS;
}

interface AuthorContext {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  userId: string | null;
  authorName: string;
  company: string | null;
}

async function resolveAuthor(): Promise<AuthorContext> {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.getClaims();
  const userId = !error && data?.claims?.sub ? data.claims.sub : null;
  const email =
    !error && typeof data?.claims?.email === 'string' ? data.claims.email : null;

  if (!userId) {
    return { supabase, userId: null, authorName: '', company: null };
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('first_name, last_name, company')
    .eq('user_id', userId)
    .maybeSingle();

  const name = [profile?.first_name, profile?.last_name]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ')
    .trim();

  const authorName =
    name || (email ? email.split('@')[0] : '') || 'Steel Trade Member';

  return {
    supabase,
    userId,
    authorName,
    company: profile?.company?.trim() || null,
  };
}

/** The signed-in identity a community form uses to prefill / gate itself. */
export async function getCommunityIdentityAction(): Promise<CommunityIdentity> {
  const { userId, authorName, company } = await resolveAuthor();
  if (!userId) return { signedIn: false, authorName: null, company: null };
  return { signedIn: true, authorName, company };
}

// ===========================================================================
// Questions
// ===========================================================================

export interface QuestionInput {
  groupId?: string | null;
  title: string;
  content: string;
  standardRef?: string;
}

export async function createQuestionAction(
  input: QuestionInput
): Promise<CommunityActionResult> {
  const { supabase, userId, authorName, company } = await resolveAuthor();
  if (!userId) return { ok: false, error: 'Please sign in to post a question.' };

  const title = clean(input.title ?? '');
  const content = clean(input.content ?? '');
  const standardRef = clean(input.standardRef ?? '');

  if (title.length < LIMITS.titleMin) {
    return { ok: false, field: 'title', error: `Title should be at least ${LIMITS.titleMin} characters.` };
  }
  if (title.length > LIMITS.titleMax) {
    return { ok: false, field: 'title', error: `Title should be under ${LIMITS.titleMax} characters.` };
  }
  if (content.length < LIMITS.bodyMin) {
    return { ok: false, field: 'content', error: `Please add at least ${LIMITS.bodyMin} characters of detail.` };
  }
  if (content.length > LIMITS.bodyMax) {
    return { ok: false, field: 'content', error: `Question is too long (max ${LIMITS.bodyMax} characters).` };
  }
  if (standardRef.length > LIMITS.standardRefMax) {
    return { ok: false, field: 'standardRef', error: 'Standard reference is too long.' };
  }
  if (tooManyLinks(content)) {
    return { ok: false, field: 'content', error: `Please keep links to ${MAX_LINKS} or fewer.` };
  }

  const { data, error } = await supabase
    .from('community_questions')
    .insert({
      group_id: input.groupId ?? null,
      user_id: userId,
      author_name: authorName,
      company,
      title,
      content,
      standard_ref: standardRef || null,
      is_verified_answer: false,
      upvotes: 0,
      replies_count: 0,
      is_active: true,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[communityActions] createQuestion failed:', error.message);
    return { ok: false, error: 'Could not post the question right now. Please try again.' };
  }

  return { ok: true, id: data?.id };
}

// ===========================================================================
// Answers
// ===========================================================================

export interface AnswerInput {
  questionId: string;
  content: string;
}

export async function createAnswerAction(
  input: AnswerInput
): Promise<CommunityActionResult> {
  const { supabase, userId, authorName, company } = await resolveAuthor();
  if (!userId) return { ok: false, error: 'Please sign in to post an answer.' };

  if (!input.questionId) {
    return { ok: false, error: 'Missing question reference.' };
  }

  const content = clean(input.content ?? '');
  if (content.length < LIMITS.bodyMin) {
    return { ok: false, field: 'content', error: `Please add at least ${LIMITS.bodyMin} characters.` };
  }
  if (content.length > LIMITS.bodyMax) {
    return { ok: false, field: 'content', error: `Answer is too long (max ${LIMITS.bodyMax} characters).` };
  }
  if (tooManyLinks(content)) {
    return { ok: false, field: 'content', error: `Please keep links to ${MAX_LINKS} or fewer.` };
  }

  const { data, error } = await supabase
    .from('community_answers')
    .insert({
      question_id: input.questionId,
      user_id: userId,
      author_name: authorName,
      company,
      content,
      upvotes: 0,
      is_verified: false,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[communityActions] createAnswer failed:', error.message);
    return { ok: false, error: 'Could not post the answer right now. Please try again.' };
  }

  return { ok: true, id: data?.id };
}

// ===========================================================================
// Buy requirements
// ===========================================================================

export interface BuyRequirementInput {
  groupId?: string | null;
  buyerName: string;
  company: string;
  requirement: string;
  location?: string;
  targetPrice?: string;
  quantityTons?: number | string | null;
}

export async function createBuyRequirementAction(
  input: BuyRequirementInput
): Promise<CommunityActionResult> {
  const { supabase, userId } = await resolveAuthor();
  if (!userId) {
    return { ok: false, error: 'Please sign in to post a buy requirement.' };
  }

  const buyerName = clean(input.buyerName ?? '');
  const company = clean(input.company ?? '');
  const requirement = clean(input.requirement ?? '');
  const location = clean(input.location ?? '');
  const targetPrice = clean(input.targetPrice ?? '');

  if (!buyerName) return { ok: false, field: 'buyerName', error: 'Buyer name is required.' };
  if (!company) return { ok: false, field: 'company', error: 'Company name is required.' };
  if (company.length > LIMITS.companyMax) {
    return { ok: false, field: 'company', error: 'Company name is too long.' };
  }
  if (requirement.length < LIMITS.bodyMin) {
    return { ok: false, field: 'requirement', error: `Please describe the requirement (at least ${LIMITS.bodyMin} characters).` };
  }
  if (requirement.length > LIMITS.bodyMax) {
    return { ok: false, field: 'requirement', error: `Requirement is too long (max ${LIMITS.bodyMax} characters).` };
  }
  if (location.length > LIMITS.locationMax) {
    return { ok: false, field: 'location', error: 'Location is too long.' };
  }
  if (targetPrice.length > LIMITS.priceMax) {
    return { ok: false, field: 'targetPrice', error: 'Target price is too long.' };
  }
  if (tooManyLinks(requirement)) {
    return { ok: false, field: 'requirement', error: `Please keep links to ${MAX_LINKS} or fewer.` };
  }

  let quantityTons: number | null = null;
  if (input.quantityTons !== null && input.quantityTons !== undefined && input.quantityTons !== '') {
    const parsed = Number(input.quantityTons);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, field: 'quantityTons', error: 'Enter a valid quantity in MT.' };
    }
    quantityTons = parsed;
  }

  const { data, error } = await supabase
    .from('community_buy_requirements')
    .insert({
      group_id: input.groupId ?? 'cg_buyers',
      user_id: userId,
      buyer_name: buyerName,
      company,
      requirement,
      location: location || null,
      target_price: targetPrice || null,
      quantity_tons: quantityTons,
      is_active: true,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[communityActions] createBuyRequirement failed:', error.message);
    return { ok: false, error: 'Could not post the requirement right now. Please try again.' };
  }

  return { ok: true, id: data?.id };
}
