import { supabase } from '@/lib/supabase';

/**
 * Community data access — Phase 1.
 *
 * Replaces the previous in-memory mock feed with real Supabase reads/writes
 * against the tables created in
 * packages/database/migrations/20261122_006_phase1_community_trust.sql:
 *
 *   community_groups             — hub membership counts (already live)
 *   community_questions          — the technical Q&A feed
 *   community_polls /
 *   community_poll_votes         — the mandi sentiment poll
 *   community_buy_requirements   — the RFQ / spot exchange feed
 *   community_logistics_updates  — the freight ticker
 *
 * Reads use the browser-safe anon client: every one of these tables has a
 * public SELECT policy, so the signed-out community page renders straight
 * from the database. Writes are best-effort and guarded — an anonymous
 * visitor may upvote and vote (public INSERT policies), and a signed-in
 * user's rows are attributed to `auth.uid()` by RLS.
 *
 * Every reader swallows its error and returns an empty result, so a page
 * load never crashes while migration 006 is still pending — it simply shows
 * an empty feed until the migration lands.
 */

export type CommunityRoomId =
  | 'mandi-rates-sentiment'
  | 'buy-rfq-exchange'
  | 'technical-qa-standards'
  | 'logistics-transport';

export interface CommunityRoom {
  id: CommunityRoomId;
  name: string;
  description: string;
  activeCount: number;
}

export interface CommunityPoll {
  id: string;
  question: string;
  options: { id: string; text: string; votes: number }[];
  totalVotes: number;
  userVotedOptionId?: string;
}

export interface TechnicalQaItem {
  id: string;
  author: string;
  company: string;
  title: string;
  content: string;
  standardRef: string;
  upvotes: number;
  repliesCount: number;
  isVerifiedAnswer: boolean;
  createdAt: string;
}

export interface BuyRequirementItem {
  id: string;
  buyerName: string;
  company: string;
  companyName: string;
  requirement: string;
  location: string;
  targetPrice: string;
  quantityTons: number;
  createdAt: string;
}

export interface LogisticsUpdateItem {
  id: string;
  route: string;
  vehicleType: string;
  ratePerMt: string;
  availability: string;
  updatedAt: string;
}

export interface ConvertedRfq {
  referenceId: string;
}

/**
 * The four product-level trading hubs shown on the community page. The hub
 * taxonomy is a UI concept, so it stays stable; each hub is linked to a live
 * `community_groups` row by slug, whose `member_count` supplies the real
 * "active traders" figure.
 */
const HUB_ROOMS: { id: CommunityRoomId; slug: string; name: string; description: string }[] = [
  {
    id: 'mandi-rates-sentiment',
    slug: 'buyers',
    name: 'Mandi Rates & Sentiment',
    description: 'Market price trends, Burrabazar rolling margins, and supply forecasts.',
  },
  {
    id: 'buy-rfq-exchange',
    slug: 'dealers',
    name: 'Buy RFQ & Spot Exchange',
    description: 'Commercial buy requirements, instant tonnage matching, and spot lifting.',
  },
  {
    id: 'technical-qa-standards',
    slug: 'quality',
    name: 'Technical QA & Standards',
    description: 'IS 1786, IS 277, gauge tolerances, MTC test certificates, and metallurgy.',
  },
  {
    id: 'logistics-transport',
    slug: 'logistics',
    name: 'Logistics & Truck Freight',
    description: 'Dankuni, Durgapur, Singur trailer freight rates, yard loading & transport updates.',
  },
];

const EMPTY_POLL: CommunityPoll = {
  id: 'poll-none',
  question: 'No active market sentiment poll right now.',
  options: [],
  totalVotes: 0,
};

/** Human-friendly relative time for feed rows. */
function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';

  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'} ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;

  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function parsePollOptions(raw: unknown): { id: string; text: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null)
    .map((o) => ({ id: String(o.id ?? ''), text: String(o.text ?? '') }))
    .filter((o) => o.id.length > 0);
}

export async function getRooms(): Promise<CommunityRoom[]> {
  const { data, error } = await supabase
    .from('community_groups')
    .select('slug, member_count')
    .eq('is_active', true);

  if (error) {
    console.error('[communityService] getRooms failed:', error.message);
  }

  const bySlug = new Map((data ?? []).map((row) => [row.slug, row]));

  return HUB_ROOMS.map((hub) => ({
    id: hub.id,
    name: hub.name,
    description: hub.description,
    activeCount: bySlug.get(hub.slug)?.member_count ?? 0,
  }));
}

export async function getPoll(userVotedOptionId?: string): Promise<CommunityPoll> {
  const { data: poll, error } = await supabase
    .from('community_polls')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[communityService] getPoll failed:', error.message);
    return { ...EMPTY_POLL, userVotedOptionId };
  }

  if (!poll) return { ...EMPTY_POLL, userVotedOptionId };

  const { data: votes } = await supabase
    .from('community_poll_votes')
    .select('option_id')
    .eq('poll_id', poll.id);

  const options = parsePollOptions(poll.options);

  const counts = new Map<string, number>();
  for (const vote of votes ?? []) {
    counts.set(vote.option_id, (counts.get(vote.option_id) ?? 0) + 1);
  }

  const mapped = options.map((option) => ({
    id: option.id,
    text: option.text,
    votes: counts.get(option.id) ?? 0,
  }));

  return {
    id: poll.id,
    question: poll.question,
    options: mapped,
    totalVotes: mapped.reduce((sum, option) => sum + option.votes, 0),
    userVotedOptionId,
  };
}

/** Record a vote and return the refreshed poll. Best-effort for anonymous voters. */
export async function votePoll(optionId: string): Promise<CommunityPoll> {
  const { data: poll } = await supabase
    .from('community_polls')
    .select('id')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!poll) return getPoll(undefined);

  const { error } = await supabase
    .from('community_poll_votes')
    .insert({ poll_id: poll.id, option_id: optionId });

  if (error) {
    console.error('[communityService] votePoll failed:', error.message);
  }

  return getPoll(optionId);
}

export async function getTechnicalQas(): Promise<TechnicalQaItem[]> {
  const { data, error } = await supabase
    .from('community_questions')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('[communityService] getTechnicalQas failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    author: row.author_name,
    company: row.company ?? 'Steel Trade Member',
    title: row.title,
    content: row.content,
    standardRef: row.standard_ref ?? 'General',
    upvotes: row.upvotes,
    repliesCount: row.replies_count,
    isVerifiedAnswer: row.is_verified_answer,
    createdAt: timeAgo(row.created_at),
  }));
}

/**
 * Upvote a question. Returns the fresh counter from the database, or `null`
 * when the write could not be recorded (e.g. the table is missing) so the
 * caller can fall back to its optimistic local count.
 */
export async function upvoteQuestion(questionId: string): Promise<number | null> {
  const { error } = await supabase
    .from('community_upvotes')
    .insert({ question_id: questionId });

  if (error) {
    console.error('[communityService] upvoteQuestion failed:', error.message);
    return null;
  }

  const { data } = await supabase
    .from('community_questions')
    .select('upvotes')
    .eq('id', questionId)
    .maybeSingle();

  return data?.upvotes ?? null;
}

export async function getBuyRequirements(): Promise<BuyRequirementItem[]> {
  const { data, error } = await supabase
    .from('community_buy_requirements')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('[communityService] getBuyRequirements failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    buyerName: row.buyer_name,
    company: row.company,
    companyName: row.company,
    requirement: row.requirement,
    location: row.location ?? '—',
    targetPrice: row.target_price ?? 'Ask on call',
    quantityTons: Number(row.quantity_tons) || 0,
    createdAt: timeAgo(row.created_at),
  }));
}

export async function getLogisticsUpdates(): Promise<LogisticsUpdateItem[]> {
  const { data, error } = await supabase
    .from('community_logistics_updates')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('[communityService] getLogisticsUpdates failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    route: row.route,
    vehicleType: row.vehicle_type,
    ratePerMt: row.rate_per_mt ?? 'On request',
    availability: row.availability ?? 'Contact desk',
    updatedAt: timeAgo(row.created_at),
  }));
}

/**
 * Convert a community buy requirement into a real trade-desk RFQ.
 *
 * Writes to the live flat `rfq_inquiries` table with the public anon key
 * (its INSERT policy allows `public`). No `.select()` is used on purpose —
 * `INSERT ... RETURNING` is served under SELECT privilege, which `anon` does
 * not hold on this table (see services/rfqService.ts).
 *
 * The community form does not collect GSTIN or a delivery pincode, so those
 * required columns are written empty; the source requirement, location and
 * target price are preserved in `custom_specs`.
 */
export async function convertBuyToRfq(item: BuyRequirementItem): Promise<ConvertedRfq | null> {
  const referenceId = `RFQ-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

  const { error } = await supabase.from('rfq_inquiries').insert({
    reference_id: referenceId,
    buyer_name: item.buyerName,
    company_name: item.company,
    gst_number: '',
    product_id: null,
    product_name: null,
    tons: item.quantityTons,
    delivery_pincode: '',
    custom_specs: `Community RFQ conversion — Location: ${item.location}; Target: ${item.targetPrice}; ${item.requirement}`,
    status: 'PENDING',
  });

  if (error) {
    console.error('[communityService] convertBuyToRfq failed:', error.message);
    return null;
  }

  return { referenceId };
}
