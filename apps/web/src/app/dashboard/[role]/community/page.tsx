import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import Link from 'next/link';
import { Users, MessageSquare, ShieldCheck, ArrowRight, Flag } from 'lucide-react';
import { getCurrentProfile } from '@/services/userService';
import { getCommunityGroups } from '@/services/platformService';
import PortalSectionHeader from '@/components/portal/PortalSectionHeader';
import PortalCommunity from '@/components/portal/PortalCommunity';
import PortalEmptyState from '@/components/portal/PortalEmptyState';
import { COMMUNITY_COPY, DASHBOARD_COPY } from '@/lib/portalCopy';
import { getWhatsAppNumber } from '@/lib/whatsapp';

/**
 * `/dashboard/[role]/community` — Community Groups.
 *
 * The groups are public rows, so this page needs no session-bound query —
 * the layout above it has already guaranteed that whoever is here is
 * signed in.
 */
export const instant = false;

export default async function CommunityPage() {
  // This page reads the session cookie (the profile, and the rows RLS scopes
  // to it), so it is request-time by definition. `connection()` also moves the
  // render into Next.js's dynamic stage, where the synchronous clock reads
  // inside the Supabase auth client (JWT expiry checks) are legal rather
  // than an "unstable value" prerender error.
  await connection();

  const profile = await getCurrentProfile();
  if (!profile) {
    redirect('/user-login?next=/dashboard');
  }

  const groups = await getCommunityGroups();

  // Aggregates are computed from the real rows — never hard-coded.
  const totalMembers = groups.reduce((sum, group) => sum + (group.memberCount || 0), 0);
  const totalPosts = groups.reduce((sum, group) => sum + (group.postCount || 0), 0);

  return (
    <div className="ss-container py-8 sm:py-10">
      <PortalSectionHeader section="community" />

      {/* Context: what this page is, and where the live exchange lives. */}
      <div className="mt-6 rounded-2xl border border-ss-line bg-white p-5">
        <p className="text-[0.86rem] leading-relaxed text-ss-muted">
          These are the trade groups Steelsetu runs on WhatsApp — join the batch that matches your
          material. For live technical Q&amp;A, buy requirements and the supplier trust scoreboard,
          use the public exchange.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Link
            href="/community"
            className="ss-tap inline-flex items-center justify-between gap-2 rounded-xl border border-ss-line bg-white px-4 py-2.5 text-[0.82rem] font-bold text-ss-text transition-colors hover:border-ss-blue hover:text-ss-blue"
          >
            Open the Community Hub &amp; Exchange
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/trust"
            className="ss-tap inline-flex items-center justify-between gap-2 rounded-xl border border-ss-line bg-white px-4 py-2.5 text-[0.82rem] font-bold text-ss-text transition-colors hover:border-ss-blue hover:text-ss-blue"
          >
            Supplier Trust Scoreboard
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Stat icon={<Users className="h-4 w-4" />} label="Trade groups" value={groups.length} />
          <Stat icon={<Users className="h-4 w-4" />} label="Members" value={totalMembers} />
          <Stat icon={<MessageSquare className="h-4 w-4" />} label="Posts" value={totalPosts} />
        </div>
      </div>

      {/* Guidelines + how to report abuse — kept next to the groups so it is
          seen before posting, not buried in a footer. */}
      <div className="mt-4 rounded-2xl border border-ss-line bg-white p-5">
        <div className="flex items-center gap-2 text-[0.82rem] font-bold text-ss-text">
          <ShieldCheck className="h-4 w-4 text-ss-blue" aria-hidden="true" />
          Community guidelines
        </div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.8rem] leading-relaxed text-ss-muted">
          <li>Post in the right room — grades, standards and site context help others answer.</li>
          <li>No spam, advertising or misleading specs. Links in titles are blocked outright.</li>
          <li>New posts are rate-limited and duplicates within 10 minutes are rejected.</li>
        </ul>
        <p className="mt-3 flex items-start gap-2 text-[0.8rem] leading-relaxed text-ss-muted">
          <Flag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" aria-hidden="true" />
          <span>
            Spotted abusive or misleading content on the public hub? Use the{' '}
            <strong className="text-ss-text">Report</strong> control on the post — reports go privately
            to the moderation desk and never change any upvote or reply count.
          </span>
        </p>
      </div>

      <div className="mt-6">
        {groups.length === 0 ? (
          <PortalEmptyState
            title={DASHBOARD_COPY.noResults}
            hint={COMMUNITY_COPY.joinHint}
            actionHref="/products"
            actionLabel={DASHBOARD_COPY.browseCatalogue}
          />
        ) : (
          <PortalCommunity
            groups={groups}
            whatsappNumber={getWhatsAppNumber()}
          />
        )}
      </div>
    </div>
  );
}

/** A small stat tile. */
function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-ss-line bg-white px-4 py-3">
      <div className="flex items-center gap-2 text-[0.7rem] font-bold uppercase tracking-wider text-ss-muted">
        <span className="text-ss-blue">{icon}</span>
        {label}
      </div>
      <p className="ss-tabular mt-1 text-lg font-extrabold text-ss-text">
        {value.toLocaleString('en-IN')}
      </p>
    </div>
  );
}
