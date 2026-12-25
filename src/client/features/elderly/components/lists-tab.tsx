import { useEffect, useRef, useState } from 'react';
import { ELDERLY_GROUPS } from '@shared/index';
import { ChoiceButtons } from '@/features/report/unit-picking';
import type { ElderlyListGroup, ElderlySheets, ElderlyView } from '@/lib/dashboard-view';
import { getGroupName } from '../progress';
import { ElderlyActionPlanTab } from './elderly-action-plan-tab';
import { ElderlyScreenedTable } from './elderly-screened-table';
import { ElderlyWaitTable } from './elderly-wait-table';
import { PeopleList } from './people-list';

const LIST_GROUPS: readonly ElderlyListGroup[] = [
  'waiting',
  'screened',
  ...ELDERLY_GROUPS.slice(1),
];

/** รายชื่อและใบงาน: the lists and work sheets of the old page, until #107 replaces them. */
export function ListsTab({
  group: chosenGroup,
  sheets,
  tambons,
  units,
  budgetYear,
  isRunning,
  onChange,
}: Pick<ElderlyView, 'group' | 'sheets'> & {
  tambons: string[];
  units: string[];
  budgetYear: string;
  isRunning: boolean;
  onChange: (view: Pick<ElderlyView, 'group' | 'sheets'>, history: 'push' | 'replace') => void;
}) {
  const group = chosenGroup ?? 'waiting';
  const area = { tambons, units, budgetYear };
  const scopeKey = JSON.stringify(area);
  // A village belongs to the area and year it was chosen in
  const [pickedVillage, setPickedVillage] = useState({ scopeKey, village: '' });
  const village = pickedVillage.scopeKey === scopeKey ? pickedVillage.village : '';
  const searchRef = useRef<HTMLInputElement>(null);
  // The pressed button leaves the page together with the sheet
  const shouldFocusSearch = useRef(false);
  useEffect(() => {
    if (!shouldFocusSearch.current || sheets) return;
    shouldFocusSearch.current = false;
    searchRef.current?.focus();
  }, [sheets]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <ChoiceButtons<ElderlySheets | 'people'>
          label="มุมมอง"
          options={[
            ['people', 'รายชื่อผู้สูงอายุ'],
            ['villages', 'ใบงานรายหมู่บ้าน'],
            ['volunteers', 'ใบงานราย อสม.'],
          ]}
          value={sheets ?? 'people'}
          onChange={(value) =>
            onChange({ group: null, sheets: value === 'people' ? null : value }, 'replace')
          }
        />
        {!sheets && (
          <label className="flex w-full items-center gap-2 text-[15px] sm:w-auto">
            <span className="flex-none">กลุ่ม</span>
            <select
              value={group}
              onChange={(e) =>
                onChange({ group: e.target.value as ElderlyListGroup, sheets: null }, 'replace')
              }
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-kram-control bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
            >
              {LIST_GROUPS.map((key) => (
                <option key={key} value={key}>
                  {getGroupName(key, isRunning)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {sheets ? (
        <ElderlyActionPlanTab
          active
          view={sheets}
          {...area}
          onInspectVillage={(key) => {
            setPickedVillage({ scopeKey, village: key });
            shouldFocusSearch.current = true;
            onChange({ group: 'waiting', sheets: null }, 'push');
          }}
        />
      ) : group === 'waiting' ? (
        <ElderlyWaitTable
          active
          {...area}
          villageFilter={village}
          onVillageFilterChange={(key) => setPickedVillage({ scopeKey, village: key })}
          searchInputRef={searchRef}
        />
      ) : group === 'screened' ? (
        <ElderlyScreenedTable active {...area} />
      ) : (
        // Another group or area starts at its first page
        <PeopleList key={`${group}|${scopeKey}`} group={group} {...area} />
      )}
    </div>
  );
}
