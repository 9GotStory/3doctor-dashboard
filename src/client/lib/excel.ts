/**
 * Excel (.xlsx) export utility — uses SheetJS (xlsx) via dynamic import.
 *
 * Why dynamic import:
 *   SheetJS is ~300KB gzipped. Loading it eagerly would triple the dashboard
 *   bundle. Dynamic import defers the cost to when the user actually clicks
 *   "Export Excel" — the main bundle stays lean.
 *
 * Thai character support:
 *   SheetJS handles UTF-8 natively. Unlike CSV (which needs BOM for Excel),
 *   .xlsx stores strings as proper UTF-8 in the OOXML zip — no encoding hacks.
 *
 * Column widths:
 *   Auto-sized based on max content length (capped at 50 chars). Saves the
 *   user from manually widening columns after opening the file.
 */

type RecordLike = Record<string, unknown>;

/**
 * Trigger .xlsx download from array-of-objects.
 *
 * @param records   Array of records (each key becomes a column header)
 * @param filename  Output filename (should end in .xlsx)
 * @param sheetName Worksheet tab name (max 31 chars, Excel limit)
 */
export async function downloadExcel(
  records: RecordLike[],
  filename: string,
  sheetName = 'Sheet1',
): Promise<void> {
  const firstRecord = records[0];
  if (!firstRecord) return;

  // Dynamic import — only loads xlsx when user actually exports
  const XLSX = await import('xlsx');

  // json_to_sheet uses Object.keys(records[0]) for column order + headers
  const ws = XLSX.utils.json_to_sheet(records);

  // Auto-size columns using reduce (SheetJS canonical pattern — avoids
  // Math.max(...records.map()) spread which can overflow V8 args limit on
  // large datasets, e.g. 12k elderly screened records).
  // Ref: https://docs.sheetjs.com/docs/getting-started/examples/export
  const keys = Object.keys(firstRecord);
  ws['!cols'] = keys.map((key) => {
    const maxLen = records.reduce(
      (max, r) => {
        const len = String(r[key] ?? '').length;
        return len > max ? len : max;
      },
      key.length, // start with header length as baseline
    );
    return { wch: Math.min(50, Math.max(10, maxLen + 2)) };
  });

  const wb = XLSX.utils.book_new();
  // Sheet name max 31 chars (Excel limit); trim + fallback if needed
  const safeName = sheetName.length > 31 ? sheetName.slice(0, 31) : sheetName;
  XLSX.utils.book_append_sheet(wb, ws, safeName);

  // compression: true → smaller file (zip deflation). Ref: SheetJS examples.
  // writeFile triggers browser download automatically (HTML5 download attr).
  XLSX.writeFile(wb, filename, { compression: true });
}
