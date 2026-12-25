import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { ELDERLY_DIMENSIONS, ELDERLY_LIST_GROUPS } from '@shared/index';
import type { DashboardUnitOption, ElderlyPeopleResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { ReportError } from '@/features/report/report-states';
import {
  areInManyTambons,
  formatVillageName,
  getVillageCode,
  UNKNOWN_VILLAGE_NAME,
} from '@/features/report/villages';
import { api, type ElderlySort } from '@/lib/api';
import {
  canBeAtRisk,
  ELDERLY_TRAITS,
  type ElderlyGroupChoice,
  type ElderlyTrait,
  type ElderlyView,
} from '@/lib/dashboard-view';
import { formatUnitName } from '@/lib/unit';
import {
  buildPeopleRows,
  describeDependency,
  describeLastYear,
  describeResult,
  getPeopleFile,
  type Person,
} from '../people';
import { explainRegistry, TRAIT_NAMES } from '../priority';
import { countPeople, getGroupName } from '../progress';
import { elderlyPeopleQueryOptions } from '../queries';
import type { ElderlySummaryUnit } from '../units';
import { useDownload } from '../use-download';
import { usePage } from '../use-page';
import { saveExcel } from '../work-sheets';
import {
  Choice,
  DownloadButton,
  DownloadError,
  FILTER_FRAME,
  FILTER_GRID,
  LIST_FRAME,
  ListTable,
  Pager,
  RowTitle,
  SearchBox,
  UnitChoice,
  VillageName,
  type Column,
} from './list-parts';

type PeopleFilters = Pick<ElderlyView, 'group' | 'only' | 'dimension' | 'village'>;
export type ListChange = Partial<ElderlyView> & { units?: string[] };

const SORTS: ReadonlyArray<readonly [ElderlySort, string]> = [
  ['', 'ผู้ที่ควรติดตามก่อน'],
  ['name_asc', 'ชื่อ ก ถึง ฮ'],
  ['name_desc', 'ชื่อ ฮ ถึง ก'],
  ['tambon_asc', 'ตำบล ก ถึง ฮ'],
  ['tambon_desc', 'ตำบล ฮ ถึง ก'],
];

/** The nine results in the order of the dimensions. The words beside it say the same. */
function ResultStrip({ results }: { results: NonNullable<Person['results']> }) {
  const styles = {
    risk: 'bg-kram text-white font-semibold',
    normal: 'bg-kram-wash text-kram-soft',
    unknown: 'border border-dashed border-kram-control text-kram-soft',
  };
  return (
    <span aria-hidden="true" className="mt-1 flex gap-0.5">
      {results.map((result, i) => (
        <span
          key={i}
          className={`grid size-[22px] place-items-center rounded text-sm leading-none ${styles[result ?? 'unknown']}`}
        >
          {i + 1}
        </span>
      ))}
    </span>
  );
}

const getColumns = (
  isRunning: boolean,
  hasLastYear: boolean,
): readonly [Column<Person>, ...Column<Person>[]] => [
  { name: 'ชื่อ-นามสกุล', cell: (p) => <RowTitle name={`${p.prefix}${p.name}`} /> },
  { name: 'อายุ (ปี)', isNumber: true, cell: (p) => p.age ?? 'ไม่ทราบ' },
  {
    name: 'หมู่บ้านและหน่วยบริการ',
    cell: (p) => (
      <>
        {p.villageNo === null ? (
          `ต.${p.tambon} (${UNKNOWN_VILLAGE_NAME})`
        ) : (
          <VillageName village={{ ...p, villageNo: p.villageNo }} />
        )}
        <span className="block text-sm text-kram-soft">
          {p.unitCode ? formatUnitName(p.unitName) : p.unitName}
        </span>
      </>
    ),
  },
  {
    name: 'อสม. ผู้รับผิดชอบหรือผู้คัดกรอง',
    cell: (p) => (
      <>
        {p.volunteer || 'ไม่มีชื่อ อสม.'}
        {p.volunteer && (
          <span className="block text-sm text-kram-soft">
            {keepWords(p.group === 'waiting' ? 'ผู้รับผิดชอบ' : 'ผู้คัดกรอง')}
          </span>
        )}
      </>
    ),
  },
  { name: 'กลุ่มศักยภาพ', cell: describeDependency },
  { name: 'ผลของปีก่อน', cell: (p) => keepWords(describeLastYear(p, hasLastYear)) },
  {
    name: 'ผลการคัดกรองปีนี้',
    cell: (p) => (
      <>
        {keepWords(describeResult(p, isRunning))}
        {p.results && <ResultStrip results={p.results} />}
      </>
    ),
  },
];

/** Nobody is found, or nobody can be, because the source of a filter is missing. */
function explainEmpty(
  only: readonly ElderlyTrait[],
  { hasLastYear, registryStatus }: ElderlyPeopleResponse,
): string {
  if (!hasLastYear && (only.includes('riskLastYear') || only.includes('noLastYear'))) {
    return 'ยังไม่มีข้อมูลของปีก่อน จึงยังแสดงรายชื่อนี้ไม่ได้ โปรดเลิกเลือกเงื่อนไขของปีก่อน';
  }
  if (only.includes('homebound') && registryStatus !== 'ok') {
    return `${explainRegistry(registryStatus)} จึงยังแสดงรายชื่อนี้ไม่ได้ โปรดเลิกเลือก${TRAIT_NAMES.homebound}`;
  }
  return 'ไม่พบผู้สูงอายุที่ตรงกับเงื่อนไข โปรดเลือกกลุ่ม หน่วยบริการ หรือเงื่อนไขอื่น หรือตรวจสอบคำค้นหา';
}

/** What the reader types, a moment after the last key. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 300);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

/** One list of everyone on both lists of the year, with every filter of the page. */
export function PeopleList({
  view: { group: chosenGroup, only, dimension, village: chosenVillage },
  tambons,
  units,
  unitOptions,
  summaryUnits,
  budgetYear,
  isRunning,
  onChange,
}: {
  view: PeopleFilters;
  tambons: string[];
  units: string[];
  unitOptions: readonly DashboardUnitOption[];
  summaryUnits: readonly ElderlySummaryUnit[];
  budgetYear: string;
  isRunning: boolean;
  onChange: (change: ListChange, history: 'push' | 'replace') => void;
}) {
  const group = chosenGroup ?? 'waiting';
  const [typed, setTyped] = useState('');
  const settled = useSettled(typed).trim();
  // Cleared at once, not after the pause
  const search = typed.trim() === '' ? '' : settled;
  const [sort, setSort] = useState<ElderlySort>('');
  const groupRef = useRef<HTMLSelectElement>(null);
  const download = useDownload();

  const unitCode =
    units.length === 1
      ? units[0]
      : units.length === 0 && unitOptions.length === 1
        ? unitOptions[0]?.code
        : undefined;
  const unit = summaryUnits.find((u) => u.unitCode === unitCode);
  const villages = unit?.villages.filter((v) => countPeople(v) > 0) ?? [];
  // After a change of unit the figures arrive later, and a village of the old unit means nothing
  const village =
    unit && !villages.some((v) => getVillageCode(v) === chosenVillage) ? null : chosenVillage;
  const inManyTambons = areInManyTambons(villages);
  const nameVillage = (code: string) => {
    const known = villages.find((v) => getVillageCode(v) === code);
    return known ? formatVillageName(known, inManyTambons) : `หมู่ที่ ${code.split('|').at(-1)}`;
  };

  const list = {
    budgetYear,
    tambons,
    units,
    group,
    only,
    dimension: canBeAtRisk(group) ? dimension : null,
    village,
    search,
    sort,
  };
  const [page, setPage] = usePage(JSON.stringify(list));
  const { data, error, isPlaceholderData, refetch } = useQuery(
    elderlyPeopleQueryOptions({ ...list, page }),
  );
  // Until the answer is here, the rows on the page belong to other filters
  const isStale = isPlaceholderData || settled !== typed.trim();

  /** Each filter in use, with what is left when it is removed. */
  const chips: Array<{ name: string; without: ListChange }> = [
    ...(group === 'all'
      ? []
      : [{ name: getGroupName(group, isRunning), without: { group: 'all' as const } }]),
    ...(units.length > 0 && unitOptions.length > 1
      ? [
          {
            name:
              units.length === 1
                ? formatUnitName(
                    unitOptions.find((u) => u.code === units[0])?.name ?? unit?.unitName ?? '',
                  )
                : `หน่วยบริการ ${formatCount(units.length)} แห่ง`,
            without: { units: [], village: null },
          },
        ]
      : []),
    ...(village ? [{ name: nameVillage(village), without: { village: null } }] : []),
    ...(list.dimension === null
      ? []
      : [
          {
            name: `พบความเสี่ยงด้าน${ELDERLY_DIMENSIONS[list.dimension - 1] ?? ''}`,
            without: { dimension: null },
          },
        ]),
    ...only.map((trait) => ({
      name: TRAIT_NAMES[trait],
      without: { only: only.filter((other) => other !== trait) },
    })),
  ];
  function removeFilter(change: ListChange) {
    // The pressed button leaves the page with its filter
    groupRef.current?.focus();
    onChange(change, 'replace');
  }

  return (
    <div className="space-y-4">
      <div className={FILTER_FRAME}>
        <div className={FILTER_GRID}>
          <SearchBox
            placeholder="ชื่อผู้สูงอายุ อสม. หมู่บ้าน หรือหน่วยบริการ"
            value={typed}
            onChange={setTyped}
          />
          <Choice
            label="กลุ่ม"
            value={group}
            selectRef={groupRef}
            onChange={(value) => {
              const next = value as ElderlyGroupChoice;
              onChange({ group: next, ...(!canBeAtRisk(next) && { dimension: null }) }, 'replace');
            }}
          >
            {(['all', ...ELDERLY_LIST_GROUPS] as const).map((key) => (
              <option key={key} value={key}>
                {getGroupName(key, isRunning)}
              </option>
            ))}
          </Choice>
          <UnitChoice
            options={unitOptions}
            units={units}
            onChange={(next) => onChange({ units: next, village: null }, 'replace')}
          />
          <Choice
            label="หมู่บ้าน"
            value={village ?? ''}
            disabled={!unitCode}
            onChange={(value) => onChange({ village: value || null }, 'replace')}
          >
            <option value="">{unitCode ? 'ทุกหมู่บ้าน' : 'โปรดเลือกหน่วยบริการก่อน'}</option>
            {village && !unit && <option value={village}>{nameVillage(village)}</option>}
            {villages.map((v) => (
              <option key={getVillageCode(v)} value={getVillageCode(v)}>
                {formatVillageName(v, inManyTambons)}
              </option>
            ))}
          </Choice>
          <Choice
            label="ด้านที่พบความเสี่ยง"
            value={list.dimension === null ? '' : String(list.dimension)}
            onChange={(value) =>
              onChange(
                value
                  ? {
                      dimension: Number(value),
                      // Nobody at risk is in the other two groups
                      ...(!canBeAtRisk(group) && { group: 'screened' }),
                    }
                  : { dimension: null },
                'replace',
              )
            }
          >
            <option value="">ไม่กำหนด</option>
            {ELDERLY_DIMENSIONS.map((name, i) => (
              <option key={name} value={i + 1}>
                ด้านที่ {i + 1} {name}
              </option>
            ))}
          </Choice>
          <Choice label="เรียงตาม" value={sort} onChange={(value) => setSort(value as ElderlySort)}>
            {SORTS.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </Choice>
        </div>
        <fieldset className="mt-3 flex flex-wrap gap-x-5">
          <legend className="sr-only">เงื่อนไขเพิ่มเติม</legend>
          {ELDERLY_TRAITS.map((trait) => (
            <label key={trait} className="flex min-h-10 items-center gap-2 text-[15px]">
              <input
                type="checkbox"
                checked={only.includes(trait)}
                onChange={(e) =>
                  onChange(
                    {
                      only: ELDERLY_TRAITS.filter((t) =>
                        t === trait ? e.target.checked : only.includes(t),
                      ),
                    },
                    'replace',
                  )
                }
                className="size-4.5 accent-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
              />
              {keepWords(TRAIT_NAMES[trait])}
            </label>
          ))}
        </fieldset>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <ul aria-label="ตัวกรองที่ใช้อยู่" className="flex flex-wrap gap-2">
            {chips.map(({ name, without }) => (
              <li key={name}>
                <button
                  type="button"
                  onClick={() => removeFilter(without)}
                  className="flex min-h-10 items-center gap-2 rounded-lg bg-kram-track px-3 text-left text-[15px] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
                >
                  <span className="sr-only">เลิกกรอง</span> {keepWords(name)}
                  <X aria-hidden="true" className="size-4 flex-none" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setTyped('');
              removeFilter({ group: 'all', units: [], village: null, dimension: null, only: [] });
            }}
            className="min-h-10 px-2 text-[15px] underline underline-offset-4 hover:text-kram-fill focus-visible:outline-2 focus-visible:outline-kram-fill"
          >
            ล้างตัวกรองทั้งหมด
          </button>
        </div>
      )}

      {data ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p aria-live="polite" className="text-[17px]">
              {isStale ? (
                'กำลังโหลดรายชื่อ…'
              ) : (
                <>
                  พบผู้สูงอายุ <b className="font-semibold">{formatCount(data.total)}</b> คน
                </>
              )}
            </p>
            <DownloadButton
              isBusy={download.busy !== null}
              disabled={isStale || data.total === 0 || download.busy !== null}
              onClick={() =>
                download.run('people', async () => {
                  const answer = await api.getElderlyPeopleExport(list);
                  await saveExcel(buildPeopleRows(answer, isRunning), {
                    ...getPeopleFile(group),
                    budgetYear,
                  });
                })
              }
            >
              ดาวน์โหลดรายชื่อ Excel
            </DownloadButton>
          </div>
          <DownloadError message={download.error} />
          <div aria-busy={isStale} className={`${LIST_FRAME} ${isStale ? 'opacity-50' : ''}`}>
            {data.records.length === 0 ? (
              <p className="px-4 py-10 text-center text-kram-soft">
                {!isStale && keepWords(explainEmpty(only, data))}
              </p>
            ) : (
              <>
                {data.records.some((person) => person.results) && (
                  <p className="border-b border-kram-rule px-4 py-2.5 text-sm text-kram-soft">
                    {keepWords(
                      'เลข 1 ถึง 9 คือลำดับของด้านที่คัดกรองตามตัวเลือก “ด้านที่พบความเสี่ยง” ช่องสีเข้มคือด้านที่พบความเสี่ยง ช่องเส้นประคือด้านที่ไม่ทราบผล',
                    )}
                  </p>
                )}
                <ListTable
                  caption="รายชื่อผู้สูงอายุ"
                  columns={getColumns(isRunning, data.hasLastYear)}
                  rows={data.records}
                  // The list has no public id, and names repeat
                  getKey={(_, i) => `${data.page}-${i}`}
                />
              </>
            )}
            <Pager page={data.page} pages={data.pages} isLoading={isStale} onChange={setPage} />
          </div>
        </>
      ) : error ? (
        <ReportError message={error.message} onRetry={refetch} />
      ) : (
        <p role="status" className="py-8 text-center text-kram-soft">
          กำลังโหลดรายชื่อ…
        </p>
      )}
    </div>
  );
}
