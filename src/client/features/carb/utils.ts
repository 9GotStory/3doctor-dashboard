import { CARB_STATUSES } from './types';
import type { CarbRecord, CarbKpi, CarbChartDatum, CarbFilters, CarbSort } from './types';

export function isStatusDone(value: unknown): boolean {
  if (value == null || value === '') return false;
  const s = String(value).trim();
  return s.startsWith('ดำเนินการสำเร็จ') || s === 'ผ่าน' || s === 'done' || s === 'true' || s === '1';
}

export function isComplete(record: CarbRecord): boolean {
  return CARB_STATUSES.every((status) => isStatusDone(record[status.key]));
}

export function computeKpis(records: CarbRecord[]): CarbKpi[] {
  const total = records.length;
  return CARB_STATUSES.map((status) => {
    const done = records.filter((r) => isStatusDone(r[status.key])).length;
    return {
      key: status.key,
      short: status.short,
      description: status.description,
      color: status.color,
      done,
      pending: total - done,
      total,
      percent: total > 0 ? Math.round((done / total) * 1000) / 10 : 0,
    };
  });
}

export function computeChartData(records: CarbRecord[]): CarbChartDatum[] {
  return computeKpis(records).map((k) => ({
    short: k.short,
    percent: k.percent,
    done: k.done,
    pending: k.pending,
    color: k.color,
  }));
}

export interface CarbUnitPerformanceDatum {
  unit: string;
  total: number;
  averagePercent: number;
  statuses: Array<{ short: string; done: number; percent: number; color: string }>;
}

/**
 * Aggregate both carb activity percentages by service unit.
 *
 * No pass/fail rule is applied here. averagePercent is used only to sort
 * service units from lower to higher overall activity coverage.
 * Blank unit names are excluded because they cannot be attributed safely.
 */
export function computeUnitPerformance(records: CarbRecord[]): CarbUnitPerformanceDatum[] {
  const groups = new Map<string, CarbRecord[]>();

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
      const statuses = CARB_STATUSES.map((status) => {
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

export function filterRecords(records: CarbRecord[], filters: CarbFilters): CarbRecord[] {
  const q = filters.search.trim().toLowerCase();
  return records.filter((r) => {
    if (filters.tambon && r['ตำบล'] !== filters.tambon) return false;
    if (filters.statusFilter === 'complete' && !isComplete(r)) return false;
    if (filters.statusFilter === 'pending' && isComplete(r)) return false;
    if (q) {
      const matches = Object.values(r).some(
        (v) => v != null && String(v).toLowerCase().includes(q),
      );
      if (!matches) return false;
    }
    return true;
  });
}

export function sortRecords(records: CarbRecord[], sort: CarbSort): CarbRecord[] {
  return [...records].sort((a, b) => {
    const av = String(a[sort.column] ?? '');
    const bv = String(b[sort.column] ?? '');
    const cmp = av.localeCompare(bv, 'th');
    return sort.direction === 'asc' ? cmp : -cmp;
  });
}

export function getUniqueTambons(records: CarbRecord[]): string[] {
  const set = new Set(
    records.map((r) => r['ตำบล']).filter((v): v is string => typeof v === 'string' && v !== ''),
  );
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
}

// Excel (.xlsx) export lives in @/lib/excel — CSV utilities removed.
