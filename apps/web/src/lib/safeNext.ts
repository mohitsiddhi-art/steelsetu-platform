/**
 * Post-sign-in redirect safety.
 *
 * Both sign-in flows remember where the visitor was headed in a `?next=` query
 * parameter and send them there after a successful sign-in. Without a check,
 * `/login?next=https://evil.example` turns the login page into an open redirect
 * that carries a freshly minted session — or a convincing phishing page — to a
 * host of the attacker's choosing.
 *
 * The rule is deliberately allowlist-shaped, not denylist-shaped: only a
 * same-origin absolute path survives. `//evil.example` (protocol-relative) and
 * `/\evil.example` (a backslash, which browsers normalise to `/`) are rejected
 * explicitly because both *look* like local paths.
 *
 * Kept dependency-free so both the staff page (server component) and the admin
 * page (client component) can share one definition rather than drifting.
 */
export function safeNextPath(value: unknown, fallback = '/trade-desk'): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const path = typeof raw === 'string' ? raw : '';

  // Must be an absolute path on this origin.
  if (!path.startsWith('/')) return fallback;
  // `//evil.example` is protocol-relative — a different origin.
  if (path.startsWith('//')) return fallback;
  // A backslash is normalised to a forward slash by browsers, so `/\evil.example`
  // is another origin in disguise.
  if (path.includes('\\')) return fallback;
  // A control character or newline can smuggle a header split downstream.
  if (/[\u0000-\u001f\u007f]/.test(path)) return fallback;

  return path;
}
