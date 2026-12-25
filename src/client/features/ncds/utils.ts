/**
 * Pure utility functions for NCDs dashboard.
 *
 * All functions are pure (no React, no fetch, no side effects) → easy to test.
 * Importable by both components and tests.
 */

import { getNcdsStage, isStatusDone, readNcdsItems } from '@shared/index';
import { NCDS_STATUSES, type NcdsRecord, type NcdsFilters, type NcdsSort } from './types';

// ─── Unit performance ───

export interface NcdsUnitPerformanceDatum {
  unit: string;
  total: number;
  averagePercent: number;
  statuses: Array<{ short: string; done: number; percent: number; color: string }>;
}

/**
 * Aggregate self-screening + the 5 NCDs role completion percentages by service unit.
 *
 * No pass/fail rule is applied here. averagePercent is used only to sort
 * service units from lower to higher overall activity coverage.
 * Blank unit names are excluded because they cannot be attributed safely.
 */
export function computeUnitPerformance(records: NcdsRecord[]): NcdsUnitPerformanceDatum[] {
  const groups = new Map<string, NcdsRecord[]>();

  records.forEach((record) => {
    const unit = String(record['สังกัดหน่วยบริการ'] ?? '').trim();
    if (!unit) return;
    const rows = groups.get(unit);
    if (rows) rows.push(record);
    else groups.set(unit, [record]);
  });

  return Array.from(groups.entries())
    .map(([unit, rows]) => {
      const total = rows.length;
      const statuses = NCDS_STATUSES.map((status) => {
        const done = rows.filter((r) => isStatusDone(r[status.key])).length;
        return {
          short: status.short,
          done,
          percent: total > 0 ? Math.round((done / total) * 1000) / 10 : 0,
          color: status.color,
        };
      });
      const averagePercent =
        statuses.length > 0
          ? Math.round(
              (statuses.reduce((sum, status) => sum + status.percent, 0) / statuses.length) * 10,
            ) / 10
          : 0;

      return {
        unit,
        total,
        averagePercent,
        statuses,
      };
    })
    .sort((a, b) => a.averagePercent - b.averagePercent || a.unit.localeCompare(b.unit, 'th'));
}

// ─── Filtering ───

/**
 * Filter records by search text + tambon + stage.
 *
 * Search matches ANY field value (case-insensitive substring).
 * Tambon is exact match.
 * stage: `null` = every stage.
 */
export function filterRecords(records: NcdsRecord[], filters: NcdsFilters): NcdsRecord[] {
  const q = filters.search.trim().toLowerCase();
  return records.filter((r) => {
    // Tambon filter
    if (filters.tambon && r['ตำบล'] !== filters.tambon) return false;
    if (filters.stage && getNcdsStage(readNcdsItems(r)) !== filters.stage) return false;
    // Search: match ANY field value
    if (q) {
      const matches = Object.values(r).some(
        (v) => v != null && String(v).toLowerCase().includes(q),
      );
      if (!matches) return false;
    }
    return true;
  });
}

// ─── Sorting (Thai locale-aware) ───

/**
 * Sort records by a column using Thai locale comparison.
 * Returns a NEW array (does not mutate input).
 */
export function sortRecords(records: NcdsRecord[], sort: NcdsSort): NcdsRecord[] {
  return [...records].sort((a, b) => {
    const av = String(a[sort.column] ?? '');
    const bv = String(b[sort.column] ?? '');
    const cmp = av.localeCompare(bv, 'th');
    return sort.direction === 'asc' ? cmp : -cmp;
  });
}

// ─── Unique values ───

/**
 * Get sorted list of unique tambons from records.
 * Sorted using Thai locale.
 */
export function getUniqueTambons(records: NcdsRecord[]): string[] {
  const set = new Set(
    records.map((r) => r['ตำบล']).filter((v): v is string => typeof v === 'string' && v !== ''),
  );
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
}

// ─── Export ───
// Excel (.xlsx) export lives in @/lib/excel — uses SheetJS via dynamic import.
// CSV utilities removed in favor of real .xlsx files (better Thai support,
// proper column widths, no Excel encoding hacks).
