import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { X } from 'lucide-react';
import { ELDERLY_GROUPS } from '@shared/index';
import { ChoiceButtons } from '@/features/report/unit-picking';
import type {
  ElderlyListGroup,
  ElderlySheets,
  ElderlyView,
  SheetState,
} from '@/lib/dashboard-view';
import { TRAIT_NAMES } from '../priority';
import { getGroupName } from '../progress';
import { getVolunteerSteps } from '../units';
import { ElderlyActionPlanTab } from './elderly-action-plan-tab';
import { ElderlyScreenedTable } from './elderly-screened-table';
import { ElderlyWaitTable } from './elderly-wait-table';
import { PeopleList } from './people-list';

const LIST_GROUPS: readonly ElderlyListGroup[] = [
  'waiting',
  'screened',
  ...ELDERLY_GROUPS.slice(1),
];

type ListView = Pick<ElderlyView, 'group' | 'only' | 'sheets' | 'state'>;

function Choice({
  label,
  value,
  onChange,
  selectRef,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  selectRef?: Ref<HTMLSelectElement>;
  children: ReactNode;
}) {
  return (
    <label className="flex w-full items-center gap-2 text-[15px] sm:w-auto">
      <span className="flex-none">{label}</span>
      <select
        ref={selectRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-10 min-w-0 flex-1 rounded-lg border border-kram-control bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
      >
        {children}
      </select>
    </label>
  );
}

/** รายชื่อและใบงาน: the lists and work sheets of the old page, until #107 replaces them. */
export function ListsTab({
  view: { group: chosenGroup, only, sheets, state },
  tambons,
  units,
  budgetYear,
  isRunning,
  onChange,
}: {
  view: ListView;
  tambons: string[];
  units: string[];
  budgetYear: string;
  isRunning: boolean;
  onChange: (view: Partial<ListView>, history: 'push' | 'replace') => void;
}) {
  const group = chosenGroup ?? 'waiting';
  const area = { tambons, units, budgetYear };
  const scopeKey = JSON.stringify(area);
  // A village belongs to the area and year it was chosen in
  const [pickedVillage, setPickedVillage] = useState({ scopeKey, village: '' });
  const village = pickedVillage.scopeKey === scopeKey ? pickedVillage.village : '';
  const searchRef = useRef<HTMLInputElement>(null);
  const groupRef = useRef<HTMLSelectElement>(null);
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
            onChange(
              { group: null, only: [], sheets: value === 'people' ? null : value, state: null },
              'replace',
            )
          }
        />
        {!sheets && (
          <Choice
            label="กลุ่ม"
            value={group}
            selectRef={groupRef}
            onChange={(value) =>
              onChange({ group: value as ElderlyListGroup, only: [], sheets: null }, 'replace')
            }
          >
            {LIST_GROUPS.map((key) => (
              <option key={key} value={key}>
                {getGroupName(key, isRunning)}
              </option>
            ))}
          </Choice>
        )}
        {sheets === 'volunteers' && (
          <Choice
            label="สถานะของ อสม."
            value={state ?? ''}
            onChange={(value) =>
              onChange({ state: (value || null) as SheetState | null }, 'replace')
            }
          >
            <option value="">ทุกสถานะ</option>
            {getVolunteerSteps(isRunning)
              // Every อสม. on the sheets has people waiting
              .filter((step) => step.key !== 'finished')
              .map((step) => (
                <option key={step.key} value={step.key}>
                  {step.short}
                </option>
              ))}
          </Choice>
        )}
      </div>
      {only.length > 0 && (
        <ul aria-label="ตัวกรองที่ใช้อยู่" className="flex flex-wrap gap-2">
          {only.map((trait) => (
            <li key={trait}>
              <button
                type="button"
                onClick={() => {
                  // This button leaves the page with its filter
                  groupRef.current?.focus();
                  onChange({ only: only.filter((other) => other !== trait) }, 'replace');
                }}
                className="flex min-h-10 items-center gap-2 rounded-lg bg-kram-wash px-3 text-[15px] hover:bg-kram-track focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
              >
                <span className="sr-only">เลิกกรอง</span> {TRAIT_NAMES[trait]}
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {sheets ? (
        <ElderlyActionPlanTab
          active
          view={sheets}
          state={state}
          {...area}
          onInspectVillage={(key) => {
            setPickedVillage({ scopeKey, village: key });
            shouldFocusSearch.current = true;
            onChange({ group: 'waiting', sheets: null }, 'push');
          }}
        />
      ) : group === 'waiting' && only.length === 0 ? (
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
        // Another group, filter or area starts at its first page
        <PeopleList
          key={`${group}|${only.join()}|${scopeKey}`}
          group={group}
          only={only}
          isRunning={isRunning}
          {...area}
        />
      )}
    </div>
  );
}
