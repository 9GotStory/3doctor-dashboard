import { useQuery } from '@tanstack/react-query';
import { ReportError } from '@/features/report/report-states';
import type { UnitPick } from '@/features/report/use-unit-pick';
import { elderlyResultsQueryOptions } from '../queries';
import { DimensionSection } from './dimension-section';
import { DimensionUnitSection } from './dimension-unit-section';
import { RecordSection } from './record-section';

/** ผลการคัดกรอง: which risks were found, where, and how the อสม. recorded them. */
export function ResultsTab({
  tambons,
  units,
  budgetYear,
  isRunning,
  pick,
  onOpenDimension,
  onOpenManyRisks,
}: {
  tambons: string[];
  units: string[];
  budgetYear: string;
  isRunning: boolean;
  /** The dimension whose detail is open, by its number. */
  pick: UnitPick;
  /** Opens the list of the people at risk in it, in one unit or everywhere on view. */
  onOpenDimension: (dimension: number, unitCode?: string) => void;
  onOpenManyRisks: () => void;
}) {
  const { data, error, isPlaceholderData, refetch } = useQuery(
    elderlyResultsQueryOptions(budgetYear, tambons, units),
  );
  if (!data) {
    return error ? (
      <ReportError message={error.message} onRetry={refetch} />
    ) : (
      <p role="status" className="py-8 text-center text-kram-soft">
        กำลังโหลดผลการคัดกรอง…
      </p>
    );
  }
  const { total } = data;
  if (!total || total.screened === 0) {
    return <p className="py-8 text-center text-kram-soft">ยังไม่มีผลการคัดกรองในพื้นที่และปีที่เลือก</p>;
  }
  return (
    <div className="space-y-8" aria-busy={isPlaceholderData}>
      <DimensionSection
        total={total}
        registryStatus={data.registryStatus}
        budgetYear={data.budgetYear}
        isRunning={isRunning}
        pick={pick}
        onOpenDimension={onOpenDimension}
        onOpenManyRisks={onOpenManyRisks}
      />
      <DimensionUnitSection
        units={data.units}
        onOpen={(unitCode, dimension) => onOpenDimension(dimension, unitCode)}
      />
      <RecordSection total={total} units={data.units} />
      <p className="max-w-[90ch] text-sm text-kram-soft">
        ข้อมูลที่ได้รับไม่ได้ระบุว่าผู้ที่พบความเสี่ยงได้รับการประเมินซ้ำหรือส่งต่อแล้วหรือไม่
      </p>
    </div>
  );
}
