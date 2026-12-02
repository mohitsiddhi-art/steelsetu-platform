'use client';

/**
 * Client-side vote memory for the community.
 *
 * Anonymous participation has no server-side identity: RLS allows a public
 * INSERT on `community_upvotes` / `community_poll_votes` but (for anonymous
 * callers, whose `user_id` is NULL) no unique key and no DELETE policy. So the
 * database cannot tell one anonymous visitor from another, or stop a repeat
 * vote that inflates the honest counter.
 *
 * The browser therefore remembers what it already voted on. That keeps the UI
 * state stable across reloads and prevents the same browser from voting twice —
 * the displayed counts stay equal to what the server actually holds.
 */

const QUESTION_KEY = 'ss.community.votedQuestions';
const POLL_KEY = 'ss.community.pollVotes';

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode / quota). Voting still works
    // for this page view; it just isn't remembered.
  }
}

/** Has this browser already upvoted the question? */
export function isQuestionVoted(questionId: string): boolean {
  return readJson<string[]>(QUESTION_KEY, []).includes(questionId);
}

/** Remember that this browser upvoted the question. */
export function markQuestionVoted(questionId: string): void {
  const list = readJson<string[]>(QUESTION_KEY, []);
  if (!list.includes(questionId)) {
    list.push(questionId);
    writeJson(QUESTION_KEY, list);
  }
}

/** The option this browser voted for on a poll, or null. */
export function getPollVote(pollId: string): string | null {
  const map = readJson<Record<string, string>>(POLL_KEY, {});
  return map[pollId] ?? null;
}

/** Remember this browser's poll choice. */
export function setPollVote(pollId: string, optionId: string): void {
  const map = readJson<Record<string, string>>(POLL_KEY, {});
  map[pollId] = optionId;
  writeJson(POLL_KEY, map);
}
