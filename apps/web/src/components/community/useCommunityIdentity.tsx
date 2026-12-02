'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import {
  getCommunityIdentityAction,
  type CommunityIdentity,
} from '@/app/actions/communityActions';

const ANONYMOUS: CommunityIdentity = {
  signedIn: false,
  authorName: null,
  company: null,
};

/**
 * Resolves the signed-in community identity on the client.
 *
 * The check runs through a Server Action (`getCommunityIdentityAction`), so
 * it is server-verified: the name/company come from the signed-in
 * `user_profiles` row and cannot be forged in the browser. A form uses this
 * to gate itself and to prefill, never to authorise a write — the write
 * action re-resolves the identity from the session regardless.
 */
export function useCommunityIdentity(): {
  loading: boolean;
  identity: CommunityIdentity;
} {
  const [loading, setLoading] = useState(true);
  const [identity, setIdentity] = useState<CommunityIdentity>(ANONYMOUS);

  useEffect(() => {
    let active = true;
    getCommunityIdentityAction()
      .then((resolved) => {
        if (active) {
          setIdentity(resolved);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { loading, identity };
}

/** The prompt shown in place of a form when the visitor is not signed in. */
export function CommunitySignInPrompt({ action }: { action: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
      <div className="flex items-center gap-2.5 text-xs text-slate-300">
        <Lock size={14} className="text-slate-500 shrink-0" />
        <span>
          <Link
            href="/user-login?next=/community"
            className="font-semibold text-ss-blue hover:underline"
          >
            Sign in
          </Link>{' '}
          to {action}.
        </span>
      </div>
      <span className="hidden text-[10px] font-mono text-slate-500 sm:block">
        Verified members only
      </span>
    </div>
  );
}
