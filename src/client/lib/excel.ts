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
  if (records.length === 0) return;

  // Strip internal keys (`unit_code`) and collect the full union of headers across rows
  const headerSet = new Set<string>();
  const sanitized = records.map((rec) => {
    const out: RecordLike = {};
    for (const [k, v] of Object.entries(rec)) {
      if (INTERNAL_EXPORT_KEYS.has(k)) continue;
      out[k] = v;
      headerSet.add(k);
    }
    return out;
  });

  const keys = Array.from(headerSet);
  if (keys.length === 0) return;

  // Dynamic import — only loads xlsx when user actually exports
  const XLSX = await import('xlsx');

  const ws = XLSX.utils.json_to_sheet(sanitized, { header: keys });

  // Auto-size columns using reduce (avoids Math.max(...spread) stack overflow on large datasets)
  ws['!cols'] = keys.map((key) => {
    const maxLen = sanitized.reduce((max, r) => {
      const len = String(r[key] ?? '').length;
      return len > max ? len : max;
    }, key.length);
    return { wch: Math.min(50, Math.max(10, maxLen + 2)) };
  });

  const wb = XLSX.utils.book_new();
  const safeName = sheetName.length > 31 ? sheetName.slice(0, 31) : sheetName;
  XLSX.utils.book_append_sheet(wb, ws, safeName);

  XLSX.writeFile(wb, filename, { compression: true });
}
