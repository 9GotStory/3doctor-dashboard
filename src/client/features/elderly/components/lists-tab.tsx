import type { ElderlySummaryResponse } from '@/types/api';
import { ChoiceButtons } from '@/features/report/unit-picking';
import type { ElderlySheets, ElderlyView } from '@/lib/dashboard-view';
import { buildListNotes } from '../notes';
import { DataNotes } from '@/features/report/data-notes';
import type { ListArea } from './list-parts';
import { PeopleList } from './people-list';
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
  isStale,
  onOpenVillage,
  onOpenOverview,
  ...area
}: ListArea & {
  view: ElderlyView;
  summary: ElderlySummaryResponse;
  /** `summary` still belongs to the area chosen before. */
  isStale: boolean;
  onOpenVillage: (unitCode: string, village: string) => void;
  onOpenOverview: () => void;
}) {
  return (
    <section aria-labelledby="elderly-lists-heading" className="space-y-4">
      <h2 id="elderly-lists-heading" className="text-xl font-semibold lg:text-2xl">
        รายชื่อและใบงาน
      </h2>
      <ChoiceButtons
        label="มุมมอง"
        options={VIEWS}
        value={view.sheets ?? 'people'}
        onChange={(value) =>
          area.onChange({
            group: null,
            only: [],
            dimension: null,
            village: null,
            screenerHash: null,
            sheets: value === 'people' ? null : value,
            state: null,
          })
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
        <PeopleList
          view={view}
          summaryUnits={summary.units}
          isStale={isStale}
          onOpenOverview={onOpenOverview}
          {...area}
        />
      )}
      {summary.total && <DataNotes notes={buildListNotes(summary.total, summary)} />}
    </section>
  );
}
