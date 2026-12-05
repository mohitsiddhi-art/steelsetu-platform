/**
 * Zero-dependency multi-tab workbook writer — SpreadsheetML 2003.
 *
 * Why this format: the repo has no `xlsx` / `exceljs` / `fflate` dependency and
 * the export must work out of the box with no credentials, so we emit the one
 * spreadsheet format that is *plain XML* — no zip container, no library, and
 * nothing to install. Excel, LibreOffice and Google Sheets all open it.
 *
 * Deliberately NOT supported: formulas, styling beyond a bold header, and merged
 * cells. This is an export of stored figures, not a model — a formula here could
 * silently disagree with the source view, which is the one thing an export must
 * never do.
 */

export interface WorkbookSheet {
  /** Worksheet name (sanitised by `sanitizeSheetName`). */
  name: string;
  /** Header row, written bold. */
  columns: string[];
  /** Body rows, in `columns` order. `null`/`undefined` become empty cells. */
  rows: (string | number | boolean | null | undefined)[][];
}

const MAX_SHEET_NAME = 31;
const ILLEGAL_SHEET_CHARS = /[[\]:*?/\\]/g;

/** Excel's sheet-name rules: ≤31 chars, no []:*?/\ , not blank, unique. */
export function sanitizeSheetName(raw: string, fallback = 'Sheet'): string {
  const cleaned = (raw ?? '').replace(ILLEGAL_SHEET_CHARS, ' ').trim().slice(0, MAX_SHEET_NAME);
  return cleaned || fallback;
}

/** XML text escaping for both element text and attribute values. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

type CellKind = { type: 'Number' | 'String' | 'Boolean'; text: string } | null;

/**
 * Number only for real finite numbers — a money string like "5000.00" stays a
 * string rather than being coerced, so nothing here can round or re-scale a
 * figure the source view produced. Booleans keep their own type so a CA can
 * filter on `is_interstate` rather than pattern-matching text.
 */
export function classifyCell(value: string | number | boolean | null | undefined): CellKind {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return { type: 'Boolean', text: value ? '1' : '0' };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { type: 'String', text: String(value) };
    return { type: 'Number', text: String(value) };
  }
  if (value === '') return null;
  return { type: 'String', text: value };
}

function cellXml(value: string | number | boolean | null | undefined, header: boolean): string {
  const kind = classifyCell(value);
  const style = header ? ' ss:StyleID="hdr"' : '';
  if (!kind) return `<Cell${style}/>`;
  return `<Cell${style}><Data ss:Type="${kind.type}">${escapeXml(kind.text)}</Data></Cell>`;
}

function rowXml(
  values: (string | number | boolean | null | undefined)[],
  header: boolean
): string {
  return `   <Row>${values.map((v) => cellXml(v, header)).join('')}</Row>`;
}

const PROLOG =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<?mso-application progid="Excel.Sheet"?>\n' +
  '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n' +
  ' xmlns:o="urn:schemas-microsoft-com:office:office"\n' +
  ' xmlns:x="urn:schemas-microsoft-com:office:excel"\n' +
  ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"\n' +
  ' xmlns:html="http://www.w3.org/TR/REC-html40">\n' +
  ' <Styles>\n' +
  '  <Style ss:ID="hdr">\n' +
  '   <Font ss:Bold="1"/>\n' +
  '   <Interior ss:Color="#EEF2F7" ss:Pattern="Solid"/>\n' +
  '  </Style>\n' +
  ' </Styles>\n';

/** Build the whole workbook. Sheet names are sanitised and de-duplicated. */
export function buildSpreadsheetXml(sheets: WorkbookSheet[]): string {
  const used = new Set<string>();
  const parts: string[] = [PROLOG];

  sheets.forEach((sheet, index) => {
    let name = sanitizeSheetName(sheet.name, `Sheet${index + 1}`);
    if (used.has(name)) {
      let n = 2;
      while (used.has(`${name.slice(0, MAX_SHEET_NAME - 2)}_${n}`)) n += 1;
      name = `${name.slice(0, MAX_SHEET_NAME - 2)}_${n}`;
    }
    used.add(name);

    parts.push(` <Worksheet ss:Name="${escapeXml(name)}">\n  <Table>\n`);
    if (sheet.columns.length > 0) {
      parts.push(rowXml(sheet.columns, true), '\n');
    }
    for (const row of sheet.rows) {
      parts.push(rowXml(row, false), '\n');
    }
    parts.push('  </Table>\n </Worksheet>\n');
  });

  parts.push('</Workbook>\n');
  return parts.join('');
}

/** `steelsetu-ca-export-YYYY-MM-DD.xls` */
export function exportFilename(isoDate: string): string {
  const day = isoDate.slice(0, 10);
  return `steelsetu-ca-export-${day}.xls`;
}
