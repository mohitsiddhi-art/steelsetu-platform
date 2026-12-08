/**
 * Per-IP rate limiting with exponential backoff.
 *
 * WHY THIS EXISTS
 * ---------------
 * The unauthenticated write surfaces — the admin/staff sign-in, the portal
 * sign-in and sign-up Server Actions, and the public RFQ form — previously
 * accepted unlimited attempts from one address. That turns an
 * offline-crackable password into an online one, and lets a script fill the
 * inquiry table.
 *
 * HONEST LIMITS — read before calling this "protected"
 * ---------------------------------------------------
 *  - The counters live in this module's memory. On a serverless host every
 *    instance keeps its **own** window, so the effective ceiling is
 *    (running instances × `max`). It is a real speed bump against a single
 *    source, and it is what can be done with no new infrastructure — but it is
 *    NOT a global quota. The upgrade path is a durable store (Upstash Redis, or
 *    a Postgres table behind a security-definer function).
 *  - `clientIpFromHeaders` reads `x-forwarded-for`, which the hosting edge
 *    sets. A caller who can reach the origin directly can forge it, so the
 *    result is used only to scope a throttle — never for an authorization
 *    decision.
 *  - The map is bounded and pruned, so a flood of distinct addresses cannot
 *    exhaust memory.
 *
 * Dependency-free and side-effect-free apart from the module-level map, so it
 * can be exercised directly by a fixture harness.
 */

export interface RateLimitRule {
  /** Window over which `max` attempts are allowed. */
  windowMs: number;
  /** Attempts permitted in a window before the first lockout. */
  max: number;
  /** First lockout, in ms. Doubles for each further breach inside the window. */
  baseLockoutMs: number;
  /** Ceiling for the doubling, so a persistent attacker is not locked out for
   *  a week after a handful of tries. */
  maxLockoutMs: number;
}

export interface RateLimitVerdict {
  ok: boolean;
  /** Whole seconds until the caller may retry. Set only when `ok` is false. */
  retryAfterSeconds?: number;
  /** Attempts left in the current window (0 once locked out). */
  remaining: number;
}

interface Bucket {
  /** Timestamps of the attempts inside the current window. */
  hits: number[];
  /** How many times this key has been locked out — drives the backoff. */
  breaches: number;
  /** Epoch ms until which the key is refused. 0 when not locked out. */
  lockedUntil: number;
  /** Last touch, for pruning. */
  seenAt: number;
}

/** Hard cap on tracked keys. Oldest-seen entries are evicted first. */
const MAX_KEYS = 5000;

const buckets = new Map<string, Bucket>();

/** Sensible defaults per surface. Tuned to be invisible to a human, hostile to
 *  a script. */
export const RATE_LIMITS = {
  /** Admin/staff ERP sign-in: 5 tries per 15 min, then 1 min doubling to 1 h. */
  adminLogin: { windowMs: 15 * 60_000, max: 5, baseLockoutMs: 60_000, maxLockoutMs: 60 * 60_000 },
  /** Portal sign-in: same shape. */
  portalSignIn: { windowMs: 15 * 60_000, max: 5, baseLockoutMs: 60_000, maxLockoutMs: 60 * 60_000 },
  /** Portal sign-up: account-creation farming — looser burst, same backoff. */
  portalSignUp: { windowMs: 60 * 60_000, max: 10, baseLockoutMs: 60_000, maxLockoutMs: 60 * 60_000 },
  /** Public RFQ form: 10 inquiries per hour. */
  rfq: { windowMs: 60 * 60_000, max: 10, baseLockoutMs: 60_000, maxLockoutMs: 60 * 60_000 },
} as const satisfies Record<string, RateLimitRule>;

function prune(now: number, rule: RateLimitRule): void {
  const staleAfter = rule.windowMs + rule.maxLockoutMs;
  for (const [key, bucket] of buckets) {
    if (now - bucket.seenAt > staleAfter) buckets.delete(key);
  }
  // Still oversized (a flood of distinct keys): drop the least recently seen.
  if (buckets.size > MAX_KEYS) {
    const oldest = [...buckets.entries()].sort((a, b) => a[1].seenAt - b[1].seenAt);
    for (const [key] of oldest.slice(0, buckets.size - MAX_KEYS)) buckets.delete(key);
  }
}

/**
 * Record an attempt against `key` and decide whether it is allowed.
 *
 * Call this **before** doing the expensive work (parsing a body, hitting Auth).
 * A refused attempt is not itself recorded, so the window cannot be extended by
 * hammering while locked out.
 */
export function checkRateLimit(
  key: string,
  rule: RateLimitRule,
  now: number = Date.now()
): RateLimitVerdict {
  prune(now, rule);

  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { hits: [], breaches: 0, lockedUntil: 0, seenAt: now };
    buckets.set(key, bucket);
  }
  bucket.seenAt = now;

  if (bucket.lockedUntil > now) {
    return {
      ok: false,
      retryAfterSeconds: Math.ceil((bucket.lockedUntil - now) / 1000),
      remaining: 0,
    };
  }
  // The lockout has elapsed: that breach is spent, start a fresh window.
  if (bucket.lockedUntil !== 0) {
    bucket.lockedUntil = 0;
    bucket.hits = [];
  }

  // Slide the window.
  bucket.hits = bucket.hits.filter((at) => now - at < rule.windowMs);

  if (bucket.hits.length >= rule.max) {
    bucket.breaches += 1;
    const lockout = Math.min(rule.baseLockoutMs * 2 ** (bucket.breaches - 1), rule.maxLockoutMs);
    bucket.lockedUntil = now + lockout;
    return {
      ok: false,
      retryAfterSeconds: Math.ceil(lockout / 1000),
      remaining: 0,
    };
  }

  bucket.hits.push(now);
  return { ok: true, remaining: rule.max - bucket.hits.length };
}

/**
 * Forget a key's history. Call on a *successful* attempt so a legitimate user
 * who fat-fingered their password twice is not left part-way to a lockout.
 */
export function clearRateLimit(key: string): void {
  buckets.delete(key);
}

/** Test-only: drop every counter. */
export function resetAllRateLimits(): void {
  buckets.clear();
}

/**
 * Best-effort client address for throttling.
 *
 * `x-forwarded-for` is a comma-separated chain; the first entry is the original
 * client as seen by the edge. Falls back to `x-real-ip`, then a constant so
 * every caller behind a stripped header still shares one bucket (fail-closed:
 * they get throttled together rather than not at all).
 */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;
  return 'unknown';
}
