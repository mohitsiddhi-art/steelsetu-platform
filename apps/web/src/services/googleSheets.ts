import { createSign } from 'crypto';
import type { CaExportBundle } from '@/services/caExportService';

/**
 * Phase F Tier 2 — guarded, strict one-way Google Sheets push.
 *
 * Rules this module exists to keep:
 *   * **values only** — template values via `spreadsheets.values:batchUpdate`
 *     with `valueInputOption=RAW`; no formulas are written and no data is read
 *     back out of Sheets into Supabase (there is no Supabase write here at all);
 *   * **no-op unless configured** — it needs `GOOGLE_SERVICE_ACCOUNT_JSON` and
 *     `GOOGLE_SHEETS_ID`; unset, `isSheetsPushConfigured()` is false and the UI
 *     shows "not configured" rather than pretending a sync exists;
 *   * **no new dependency** — the service-account JWT is signed with node's
 *     `crypto`, and the REST calls use `fetch`.
 *
 * The only Google-side read is the list of existing tab titles (needed to decide
 * which tabs to create); no cell values are ever read back, and nothing flows
 * Google → Supabase.
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export interface SheetsPushResult {
  ok: boolean;
  /** Tab titles that were written. */
  pushed?: string[];
  error?: 'not_configured' | 'bad_service_account' | 'auth_failed' | 'sheets_api_failed' | 'push_failed';
  detail?: string;
}

export function isSheetsPushConfigured(): boolean {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() && process.env.GOOGLE_SHEETS_ID?.trim());
}

function loadServiceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.client_email || !parsed.private_key) return null;
    // Env-stored keys usually carry escaped newlines.
    return { client_email: parsed.client_email, private_key: parsed.private_key.replace(/\\n/g, '\n') };
  } catch {
    return null;
  }
}

const b64url = (input: string): string => Buffer.from(input, 'utf8').toString('base64url');

async function getAccessToken(sa: ServiceAccount): Promise<string | null> {
  const issued = Math.floor(Date.now() / 1000);
  const signingInput = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: issued,
      exp: issued + 3600,
    })
  )}`;

  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  const assertion = `${signingInput}.${signer.sign(sa.private_key).toString('base64url')}`;

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as { access_token?: string };
  return json.access_token ?? null;
}

/** Existing tab titles — the only thing ever read back from the spreadsheet. */
async function existingTitles(spreadsheetId: string, token: string): Promise<string[] | null> {
  const res = await fetch(`${SHEETS_API}/${spreadsheetId}?fields=sheets.properties.title`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { sheets?: { properties?: { title?: string } }[] };
  return (json.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean);
}

async function addTabs(spreadsheetId: string, titles: string[], token: string): Promise<boolean> {
  const res = await fetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: titles.map((title) => ({ addSheet: { properties: { title } } })),
    }),
  });
  return res.ok;
}

/** `values:batchUpdate` with RAW — writes stored values, never formulas. */
async function writeValues(
  spreadsheetId: string,
  bundle: CaExportBundle,
  token: string
): Promise<boolean> {
  const data = bundle.sheets.map((sheet) => ({
    range: `${sheet.name}!A1`,
    majorDimension: 'ROWS',
    values: [sheet.columns, ...sheet.rows.map((row) => row.map((v) => (v ?? null) as string | number))],
  }));

  const res = await fetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  });
  return res.ok;
}

/**
 * Push the bundle into the configured spreadsheet. Never throws — a failure
 * returns a typed code so the UI can say exactly what happened.
 */
export async function pushCaExportToSheets(bundle: CaExportBundle): Promise<SheetsPushResult> {
  if (!isSheetsPushConfigured()) return { ok: false, error: 'not_configured' };

  const sa = loadServiceAccount();
  if (!sa) return { ok: false, error: 'bad_service_account' };

  const spreadsheetId = process.env.GOOGLE_SHEETS_ID as string;

  try {
    const token = await getAccessToken(sa);
    if (!token) return { ok: false, error: 'auth_failed' };

    const titles = await existingTitles(spreadsheetId, token);
    if (!titles) return { ok: false, error: 'sheets_api_failed', detail: 'could not list tabs' };

    const wanted = bundle.sheets.map((s) => s.name);
    const missing = wanted.filter((t) => !titles.includes(t));
    if (missing.length > 0 && !(await addTabs(spreadsheetId, missing, token))) {
      return { ok: false, error: 'sheets_api_failed', detail: `could not create ${missing.join(', ')}` };
    }

    if (!(await writeValues(spreadsheetId, bundle, token))) {
      return { ok: false, error: 'sheets_api_failed', detail: 'values:batchUpdate refused' };
    }

    return { ok: true, pushed: wanted };
  } catch (err) {
    return { ok: false, error: 'push_failed', detail: err instanceof Error ? err.message : 'unknown' };
  }
}
