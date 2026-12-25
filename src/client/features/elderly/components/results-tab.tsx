import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ElderlyScreenedUnitStat } from '@/types/api';
import { ReportError } from '@/features/report/report-states';
import { elderlyQueryOptions } from '../queries';
import type { ElderlyScreenedSummary } from '../types';
import { computeDimChartData, computeResultChartData, computeTambonChartData } from '../utils';
import { ElderlyDimChart } from './elderly-dim-chart';
import { ElderlyResultChart } from './elderly-result-chart';
import { ElderlyTambonChart } from './elderly-tambon-chart';
import { ElderlyUnitPerformanceChart } from './elderly-unit-performance-chart';

const EMPTY_UNIT_STATS: ElderlyScreenedUnitStat[] = [];

/** ผลการคัดกรอง: the charts of the old page, until #106 replaces them. */
export function ResultsTab({
  tambons,
  units,
  budgetYear,
}: {
  tambons: string[];
  units: string[];
  budgetYear: string;
}) {
  const { data, isLoading, error, refetch } = useQuery(
    elderlyQueryOptions(tambons, budgetYear, units),
  );
  const summary = (data?.screened.summary ?? null) as ElderlyScreenedSummary | null;
  const results = useMemo(() => (summary ? computeResultChartData(summary) : []), [summary]);
  const byTambon = useMemo(() => (summary ? computeTambonChartData(summary) : []), [summary]);
  const dimensions = useMemo(() => (summary ? computeDimChartData(summary) : []), [summary]);

  if (isLoading) {
    return (
      <p role="status" className="py-8 text-center text-kram-soft">
        กำลังโหลดผลการคัดกรอง…
      </p>
    );
  }
  if (!data || data.error) {
    return (
      <ReportError
        message={data?.error ?? (error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ')}
        onRetry={refetch}
      />
    );
  }
  if (!summary) {
    return <p className="py-8 text-center text-kram-soft">ยังไม่มีผลการคัดกรองในพื้นที่และปีที่เลือก</p>;
  }
  const unitStats = summary.units ?? EMPTY_UNIT_STATS;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ElderlyResultChart data={results} />
        <ElderlyTambonChart data={byTambon} unitData={unitStats} />
      </div>
      {unitStats.length >= 2 && (
        <ElderlyUnitPerformanceChart data={unitStats} budgetYear={budgetYear} />
      )}
      <ElderlyDimChart data={dimensions} />
    </div>
  );
}
