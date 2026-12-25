export const NO_DATA_LABEL = 'ไม่มีข้อมูล';

/** Formats an API percentage; `null` means no rows exist, which must never read as 0%. */
export function formatPercent(value: number | null): string {
  return value === null ? NO_DATA_LABEL : `${value}%`;
}
