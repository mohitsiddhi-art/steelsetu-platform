import { History } from 'lucide-react';
import { QUOTE_STAGE_LABEL } from '@/lib/quoteStage';
import { formatDateTime } from '@/lib/format';
import type { QuoteTimelineEvent } from '@/services/deskFollowUpService';

/**
 * A quotation's round trip, as the database recorded it.
 *
 * Every row here was appended by the trigger on `quotes` (migration 043), never by
 * the app — so this is a record, not a log we could forget to write to.
 *
 * The actor is described only as far as it is actually known. A token response
 * arrives with no user attached at all (`auth.uid()` is null — the private link is
 * the credential, not a person), so the trigger stores `system` and this component
 * says what actually happened instead of inventing a name: the buyer acted through
 * their private link. Hat-tipping a guess as a fact is how an audit trail stops
 * being one.
 */
function actorLine(event: QuoteTimelineEvent): string {
  if (event.actorRole === 'staff') return 'by the desk';
  if (event.actorRole === 'buyer') return 'by the buyer';

  // `system`: the acting user is genuinely unidentified. Say the mechanism.
  if (event.toStatus === 'accepted') return "accepted via the buyer's private link";
  if (event.toStatus === 'rejected') return "declined via the buyer's private link";
  if (event.toStatus === 'negotiation') return "revision requested via the buyer's private link";
  return 'recorded automatically';
}

function stageName(status: string | null): string {
  if (!status) return '—';
  return QUOTE_STAGE_LABEL[status as keyof typeof QUOTE_STAGE_LABEL] ?? status;
}

export default function QuoteTimeline({ events }: { events: QuoteTimelineEvent[] }) {
  if (events.length === 0) {
    return (
      <p className="text-[11px] text-slate-500">
        No transitions recorded yet. Every stage change is logged by the database from here on — including one made
        from the buyer&apos;s private link.
      </p>
    );
  }

  return (
    <div>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        <History className="h-3 w-3" aria-hidden="true" /> Round trip
      </p>
      <ol className="mt-1.5 space-y-1.5 text-[11px] text-slate-400">
        {events.map((e) => (
          <li key={e.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-mono text-slate-500">{formatDateTime(e.createdAt)}</span>
            <span className="font-mono text-slate-300">
              {stageName(e.fromStatus)} <span className="text-slate-500">→</span> {stageName(e.toStatus)}
            </span>
            <span className="text-slate-500">{actorLine(e)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
        Source: <span className="font-mono">quote_status_events</span> — appended by a trigger on{' '}
        <span className="font-mono">quotes</span>, readable by the desk only. It carries no desk note and no mill rate:
        the note thread stays on the quotation itself.
      </p>
    </div>
  );
}
