/**
 * Pure utility functions for NCDs dashboard.
 *
 * All functions are pure (no React, no fetch, no side effects) → easy to test.
 * Importable by both components and tests.
 */

import { getNcdsStage, readNcdsItems } from '@shared/index';
import type { NcdsFilters, NcdsRecord, NcdsSort } from './types';

// ─── Filtering ───

/**
 * Filter records by search text + tambon + service unit + stage.
 *
 * Search matches ANY field value (case-insensitive substring).
 * Tambon is exact match.
 * unitCode and stage: `null` = all.
 */
export function filterRecords(records: NcdsRecord[], filters: NcdsFilters): NcdsRecord[] {
  const q = filters.search.trim().toLowerCase();
  return records.filter((r) => {
    // Tambon filter
    if (filters.tambon && r['ตำบล'] !== filters.tambon) return false;
    if (filters.unitCode && r.unit_code !== filters.unitCode) return false;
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
