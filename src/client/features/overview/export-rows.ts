import type { DashboardOverviewUnitRow } from '@/types/api';
import { NO_DATA_LABEL } from './format';
import { NCDS_ITEM_LABELS } from './roster';

/** Column names of the file since its first version; the page itself says `นับให้ประชาชน`. */
const CARB_COLUMNS = ['นับของตนเอง', 'ชวนประชาชนนับ'] as const;

type ExportRow = Record<string, string | number>;

const orNoData = (value: number | null | undefined) => value ?? NO_DATA_LABEL;

function countColumns(
  labels: readonly string[],
  done: readonly number[],
  total: number,
  suffix: string,
): ExportRow {
  return Object.fromEntries(
    labels.map((label, i) => [`${label} ${suffix}`, total === 0 ? NO_DATA_LABEL : (done[i] ?? 0)]),
  );
}

/** Aggregate-only rows for Excel: counts and percentages per unit, never a person (ADR-0010). */
export function buildOverviewExportRows(
  rows: readonly DashboardOverviewUnitRow[],
  previousByCode: ReadonlyMap<string, DashboardOverviewUnitRow>,
  previousYear: string | null,
): ExportRow[] {
  return rows.map((row, index) => {
    const previous = previousByCode.get(row.unitCode);
    const elderly = (count: number) =>
      row.elderlyCoveragePercent === null ? NO_DATA_LABEL : count;
    return {
      ลำดับ: index + 1,
      รหัสหน่วยบริการ: row.unitCode || '-',
      หน่วยบริการ: row.unitName,
      ตำบลที่ดูแล: row.coveredTambons.join(', ') || row.tambon || '-',
      จำนวนหมู่บ้าน: row.villageCount,
      'ผู้สูงอายุ คัดกรองแล้ว (%)': orNoData(row.elderlyCoveragePercent),
      'ผู้สูงอายุ คัดกรองแล้ว (คน)': elderly(row.elderlyScreened),
      'ผู้สูงอายุ รอคัดกรอง (คน)': elderly(row.elderlyWait),
      'ผู้สูงอายุ ปกติ (คน)': elderly(row.elderlyNormal),
      'ผู้สูงอายุ เสี่ยง (คน)': elderly(row.elderlyRisk),
      'ผู้สูงอายุ เสี่ยง (%)': orNoData(row.elderlyRiskPercent),
      'NCDs เฉลี่ย (%)': orNoData(row.ncdsAvgPercent),
      'NCDs อสม. ทั้งหมด (คน)': row.ncdsTotal,
      'NCDs อสม. ที่ยังไม่เริ่ม (คน)': row.ncdsTotal === 0 ? NO_DATA_LABEL : row.ncdsNotStarted,
      ...countColumns(NCDS_ITEM_LABELS, row.ncdsDone, row.ncdsTotal, '(อสม. ที่ทำแล้ว)'),
      'นับคาร์บ เฉลี่ย (%)': orNoData(row.carbAvgPercent),
      'นับคาร์บ อสม. ทั้งหมด (คน)': row.carbTotal,
      'นับคาร์บ อสม. ที่ยังไม่เริ่ม (คน)': row.carbTotal === 0 ? NO_DATA_LABEL : row.carbNotStarted,
      ...countColumns(CARB_COLUMNS, row.carbDone, row.carbTotal, '(อสม. ที่ทำแล้ว)'),
      ...(previousYear
        ? {
            [`สิ้นปี ${previousYear} ผู้สูงอายุ คัดกรองแล้ว (%)`]: orNoData(
              previous?.elderlyCoveragePercent,
            ),
            [`สิ้นปี ${previousYear} NCDs เฉลี่ย (%)`]: orNoData(previous?.ncdsAvgPercent),
            [`สิ้นปี ${previousYear} นับคาร์บ เฉลี่ย (%)`]: orNoData(previous?.carbAvgPercent),
          }
        : {}),
    };
  });
}
