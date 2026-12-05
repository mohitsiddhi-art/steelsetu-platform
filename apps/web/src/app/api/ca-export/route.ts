import { connection } from 'next/server';
import { NextResponse, type NextRequest } from 'next/server';
import { isSignedIn } from '@/services/authService';
import { buildCaExportBundle } from '@/services/caExportService';
import { buildSpreadsheetXml, exportFilename } from '@/lib/workbook';
import { isSheetsPushConfigured, pushCaExportToSheets } from '@/services/googleSheets';

/**
 * Phase F — CA export endpoint. Read-only, session-scoped, one-way.
 *
 *   GET  /api/ca-export            → multi-tab SpreadsheetML workbook (.xls)
 *   GET  /api/ca-export?format=json → sheet names + row counts + push status
 *   POST /api/ca-export            → guarded Google Sheets push (values only)
 *
 * The caller's session is the authorisation: a merchant exports its own tenant,
 * staff exports what staff may read. No service-role key is used anywhere in this
 * path, and no branch writes to Supabase.
 */

export const instant = false;

export async function GET(request: NextRequest) {
  await connection();

  if (!(await isSignedIn())) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const format = request.nextUrl.searchParams.get('format') ?? 'xls';
  const bundle = await buildCaExportBundle();

  if (format === 'json') {
    return NextResponse.json(
      {
        generatedAt: bundle.generatedAt,
        counts: bundle.counts,
        sheets: bundle.sheets.map((s) => ({ name: s.name, columns: s.columns.length, rows: s.rows.length })),
        sheetsConfigured: isSheetsPushConfigured(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const xml = buildSpreadsheetXml(bundle.sheets);

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exportFilename(bundle.generatedAt)}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST() {
  await connection();

  if (!(await isSignedIn())) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  if (!isSheetsPushConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: 'not_configured',
        detail: 'Set GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_SHEETS_ID to enable the push.',
      },
      { status: 503 }
    );
  }

  const bundle = await buildCaExportBundle();
  const result = await pushCaExportToSheets(bundle);

  return NextResponse.json(result, {
    status: result.ok ? 200 : 502,
    headers: { 'Cache-Control': 'no-store' },
  });
}
