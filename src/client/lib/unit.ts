/**
 * Presentation-only service-unit name formatter.
 * Keeps the original value as the data key; this function is only for chart labels.
 */
export function formatUnitName(name: string): string {
  const n = String(name ?? '').trim();
  if (!n) return '—';
  if (n === 'โรงพยาบาลสอง') return 'รพ.สอง';
  if (n.includes('สถานบริการสาธารณสุขชุมชน')) {
    return n.replace('สถานบริการสาธารณสุขชุมชน', 'สสช.').trim();
  }
  if (n.includes('สำนักงานสาธารณสุขอำเภอ')) {
    return n.replace('สำนักงานสาธารณสุขอำเภอ', 'สสอ.').trim();
  }
  if (n.includes('โรงพยาบาลส่งเสริมสุขภาพตำบล')) {
    return n.replace('โรงพยาบาลส่งเสริมสุขภาพตำบล', 'รพ.สต.').trim();
  }
  return n;
}
