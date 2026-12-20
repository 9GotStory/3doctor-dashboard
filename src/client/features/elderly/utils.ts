/**
 * Pure utility functions for ElderlyDashboard.
 * All functions are pure — no React, no fetch, no side effects.
 */

import { ELDERLY_DIMS } from './types';
import type {
  ElderlyWaitRecord,
  ElderlyWaitFilters,
  ElderlySort,
  ElderlyScreenedSummary,
  DimChartDatum,
  TambonChartDatum,
  ResultChartDatum,
} from './types';

// ─── Wait records (client-side operations) ───

export function filterWaitRecords(
  records: ElderlyWaitRecord[],
  filters: ElderlyWaitFilters,
): ElderlyWaitRecord[] {
  const q = filters.search.trim().toLowerCase();
  return records.filter((r) => {
    if (filters.tambon && r['ตำบล'] !== filters.tambon) return false;
    if (q) {
      const matches = Object.values(r).some(
        (v) => v != null && String(v).toLowerCase().includes(q),
      );
      if (!matches) return false;
    }
    return true;
  });
}

export function sortWaitRecords(
  records: ElderlyWaitRecord[],
  sort: ElderlySort | null,
): ElderlyWaitRecord[] {
  if (!sort) return records;
  return [...records].sort((a, b) => {
    const av = String(a[sort.column] ?? '');
    const bv = String(b[sort.column] ?? '');
    const cmp = av.localeCompare(bv, 'th');
    return sort.direction === 'asc' ? cmp : -cmp;
  });
}

export function getUniqueWaitTambons(records: ElderlyWaitRecord[]): string[] {
  const set = new Set(
    records.map((r) => r['ตำบล']).filter((v): v is string => typeof v === 'string' && v !== ''),
  );
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
}

// ─── Chart data from pre-aggregated summary ───

export function computeDimChartData(summary: ElderlyScreenedSummary): DimChartDatum[] {
  return ELDERLY_DIMS.map((dim) => {
    // 3doctor exports ด้านที่ 1 with prefix 'ผลการคัดกรอง_' — handle both keys
    const counts = summary.dimCounts[dim] ?? summary.dimCounts['ผลการคัดกรอง_' + dim];
    const total = counts?.total ?? 0;
    const risk = counts?.risk ?? 0;
    return {
      dim,
      total,
      risk,
      percent: total > 0 ? Math.round((risk / total) * 1000) / 10 : 0,
    };
  });
}

export function computeTambonChartData(summary: ElderlyScreenedSummary): TambonChartDatum[] {
  return (summary.tambons ?? []).map((t) => ({
    name: t.name,
    normal: t.normal,
    risk: t.risk,
  }));
}

export function computeResultChartData(summary: ElderlyScreenedSummary): ResultChartDatum[] {
  return [
    { name: 'ปกติ', value: summary.normal, color: '#10b981' },
    { name: 'เสี่ยง', value: summary.risk, color: '#ef4444' },
  ];
}

// ─── Export ───
// Excel (.xlsx) export lives in @/lib/excel — CSV utilities removed.
