import type { DashboardUnitOption, ElderlySummaryResponse } from '@/types/api';
import { keepWords } from '@/features/overview/format';
import { ChoiceButtons } from '@/features/report/unit-picking';
import type { ElderlySheets, ElderlyView } from '@/lib/dashboard-view';
import { buildNotes } from '../notes';
import type { ElderlyTotal } from '../progress';
import { DataNotes } from './data-notes';
import { PeopleList, type ListChange } from './people-list';
import { VillageList } from './village-list';
import { VolunteerList } from './volunteer-list';

const VIEWS: ReadonlyArray<readonly [ElderlySheets | 'people', string]> = [
  ['people', 'รายชื่อผู้สูงอายุ'],
  ['volunteers', 'ราย อสม.'],
  ['villages', 'รายหมู่บ้าน'],
];

/** รายชื่อและใบงาน: who to follow up, by person, by อสม. and by village. */
export function ListsTab({
  view,
  summary,
  total,
  isStale,
  tambons,
  units,
  unitOptions,
  budgetYear,
  isRunning,
  onChange,
  onOpenVillage,
}: {
  view: ElderlyView;
  summary: ElderlySummaryResponse;
  total: ElderlyTotal;
  /** `summary` still belongs to the area chosen before. */
  isStale: boolean;
  tambons: string[];
  units: string[];
  unitOptions: readonly DashboardUnitOption[];
  budgetYear: string;
  isRunning: boolean;
  onChange: (change: ListChange, history: 'push' | 'replace') => void;
  onOpenVillage: (unitCode: string, village: string) => void;
}) {
  const area = { tambons, units, unitOptions, budgetYear, isRunning, onChange };
  return (
    <section aria-labelledby="elderly-lists-heading" className="space-y-4">
      <div>
        <h2 id="elderly-lists-heading" className="text-xl font-semibold lg:text-2xl">
          รายชื่อและใบงานสำหรับติดตามงาน
        </h2>
        <p className="mt-1 max-w-[90ch]">
          {keepWords('ดูเป็นรายบุคคล ราย อสม. หรือรายหมู่บ้าน และดาวน์โหลดเป็นไฟล์ Excel ไปใช้ในพื้นที่ได้')}
        </p>
      </div>
      <ChoiceButtons
        label="มุมมอง"
        options={VIEWS}
        value={view.sheets ?? 'people'}
        onChange={(value) =>
          onChange(
            {
              group: null,
              only: [],
              dimension: null,
              village: null,
              sheets: value === 'people' ? null : value,
              state: null,
            },
            'replace',
          )
        }
      />
      {view.sheets === 'volunteers' ? (
        <VolunteerList state={view.state} {...area} />
      ) : view.sheets === 'villages' ? (
        <VillageList
          summaryUnits={summary.units}
          registryStatus={summary.registryStatus}
          isStale={isStale}
          onOpenVillage={onOpenVillage}
          {...area}
        />
      ) : (
        <PeopleList view={view} summaryUnits={summary.units} {...area} />
      )}
      <DataNotes notes={buildNotes(total, summary)} />
    </section>
  );
}
