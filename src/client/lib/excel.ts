/**
 * Excel (.xlsx) export utility — uses SheetJS (xlsx) via dynamic import.
 *
 * Strips internal technical columns (`unit_code`) automatically so Thai exports
 * stay clean, and computes column headers across the union of all rows so
 * optional columns omitted on row 0 are never dropped from width sizing.
 */

type RecordLike = Record<string, unknown>;

const INTERNAL_EXPORT_KEYS = new Set(['unit_code']);

/**
 * Formats a Date as local calendar `YYYY-MM-DD` (avoiding UTC day-lag between
 * 00:00 and 06:59 `Asia/Bangkok` time).
 */
export function formatLocalDate(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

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
  await downloadWorkbook([{ name: sheetName, records }], filename);
}

/** Trigger .xlsx download with one worksheet per entry. A sheet without records is left out. */
export async function downloadWorkbook(
  sheets: ReadonlyArray<{ name: string; records: RecordLike[] }>,
  filename: string,
): Promise<void> {
  const tables = sheets.flatMap(({ name, records }) => {
    const table = toTable(records);
    return table.keys.length > 0 ? [{ name, ...table }] : [];
  });
  if (tables.length === 0) return;

  // Dynamic import — only loads xlsx when user actually exports
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const { name, keys, rows } of tables) {
    const ws = XLSX.utils.json_to_sheet(rows, { header: keys });
    // Auto-size columns using reduce (avoids Math.max(...spread) stack overflow on large datasets)
    ws['!cols'] = keys.map((key) => {
      const maxLen = rows.reduce((max, r) => {
        const len = String(r[key] ?? '').length;
        return len > max ? len : max;
      }, key.length);
      return { wch: Math.min(50, Math.max(10, maxLen + 2)) };
    });
    XLSX.utils.book_append_sheet(wb, ws, name.length > 31 ? name.slice(0, 31) : name);
  }
  XLSX.writeFile(wb, filename, { compression: true });
}

/** Strips internal keys (`unit_code`) and collects the full union of headers across rows. */
function toTable(records: RecordLike[]): { keys: string[]; rows: RecordLike[] } {
  const keys = new Set<string>();
  const rows = records.map((record) => {
    const entries = Object.entries(record).filter(([key]) => !INTERNAL_EXPORT_KEYS.has(key));
    for (const [key] of entries) keys.add(key);
    return Object.fromEntries(entries);
  });
  return { keys: [...keys], rows };
}
