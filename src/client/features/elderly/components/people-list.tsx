import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { ELDERLY_DIMENSIONS, ELDERLY_LIST_GROUPS } from '@shared/index';
import type { ElderlyPeopleResponse } from '@/types/api';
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
import { getUnitOnView } from '@/lib/unit-on-view';
import {
  buildPeopleRows,
  describeDependency,
  describeHouse,
  describeLastYear,
  describeResult,
  getPeopleFile,
  type Person,
} from '../people';
import { explainRegistry, TRAIT_NAMES } from '../priority';
import { countPeople, getGroupName } from '../progress';
import { elderlyPeopleQueryOptions } from '../queries';
import { findWithPeople, type ElderlySummaryUnit } from '../units';
import { useDownload } from '@/features/report/use-download';
import { usePage } from '@/features/report/use-page';
import { saveExcel } from '../work-sheets';
import {
  Blank,
  BUTTON,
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
  type Column,
} from '@/features/report/list-parts';
import { UnitChoice, VillageName, type ListArea, type ListChange } from './list-parts';

type PeopleFilters = Pick<ElderlyView, 'group' | 'only' | 'dimension' | 'village' | 'screenerHash'>;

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

/** `isMixed`: people of both lists, so a row has to say what its อสม. did. */
const getColumns = (
  isRunning: boolean,
  hasLastYear: boolean,
  isMixed: boolean,
): readonly [Column<Person>, ...Column<Person>[]] => [
  { name: 'ชื่อ-นามสกุล', cell: (p) => <RowTitle name={`${p.prefix}${p.name}`} /> },
  { name: 'อายุ (ปี)', isNumber: true, cell: (p) => p.age ?? 'ไม่ทราบ' },
  {
    name: 'หมู่บ้านและหน่วยบริการ',
    cell: (p) => {
      const house = describeHouse(p);
      return (
        <>
          {p.villageNo === null ? (
            <>
              ต.{p.tambon} <span className="sr-only">{UNKNOWN_VILLAGE_NAME}</span>
            </>
          ) : (
            <VillageName village={{ ...p, villageNo: p.villageNo }} />
          )}
          {house && <span className="block text-sm text-kram-soft">{keepWords(house)}</span>}
          <span className="block text-sm text-kram-soft">
            {p.unitCode ? formatUnitName(p.unitName) : p.unitName}
          </span>
        </>
      );
    },
  },
  {
    name: 'อสม.',
    cell: (p) => (
      <>
        {p.volunteer || <Blank>ไม่มีชื่อ อสม.</Blank>}
        {isMixed && p.volunteer && (
          <span className="block text-sm text-kram-soft">
            {keepWords(p.group === 'waiting' ? 'ผู้รับผิดชอบ' : 'ผู้คัดกรอง')}
          </span>
        )}
      </>
    ),
  },
  {
    name: 'กลุ่มศักยภาพ',
    cell: (p) => (p.dependency ? describeDependency(p) : <Blank>{describeDependency(p)}</Blank>),
  },
  {
    name: 'ผลของปีก่อน',
    cell: (p) => {
      const text = describeLastYear(p, hasLastYear);
      return hasLastYear && p.lastYearRisks !== null ? keepWords(text) : <Blank>{text}</Blank>;
    },
  },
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
  return 'ไม่พบผู้สูงอายุที่ตรงกับเงื่อนไข โปรดเปลี่ยนตัวกรองหรือคำค้นหา';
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
  view: { group: chosenGroup, only, dimension, village, screenerHash },
  summaryUnits,
  isStale: isOldSummary,
  onOpenOverview,
  ...area
}: ListArea & {
  view: PeopleFilters;
  summaryUnits: readonly ElderlySummaryUnit[];
  /** `summaryUnits` still belong to the area chosen before. */
  isStale: boolean;
  onOpenOverview: () => void;
}) {
  const { tambons, units, unitOptions, budgetYear, isRunning, onChange } = area;
  const group = chosenGroup ?? 'waiting';
  const [typed, setTyped] = useState('');
  const settled = useSettled(typed).trim();
  // Cleared at once, not after the pause
  const search = typed.trim() === '' ? '' : settled;
  const [sort, setSort] = useState<ElderlySort>('');
  const groupRef = useRef<HTMLSelectElement>(null);
  const chipsRef = useRef<HTMLUListElement>(null);
  const shouldReveal = useRef(screenerHash !== null);
  const download = useDownload();

  // By the filters of now, not of the figures: a pick below acts on them
  const unitCode = getUnitOnView(
    area,
    isOldSummary ? [] : findWithPeople(summaryUnits).map((u) => u.unitCode),
  );
  const unit = summaryUnits.find((u) => u.unitCode === unitCode);
  const villages = unit?.villages.filter((v) => countPeople(v) > 0) ?? [];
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
    screenerHash,
    search,
    sort,
  };
  const [page, setPage] = usePage(JSON.stringify(list));
  const { data, error, isPlaceholderData, refetch } = useQuery(
    elderlyPeopleQueryOptions({ ...list, page }),
  );
  const hasAnswer = data !== undefined;
  useEffect(() => {
    // Opened for one อสม.: on a phone their name stands two screens down. Not before the rows are
    // here, because the page is too short to scroll that far without them
    if (!hasAnswer || !shouldReveal.current) return;
    shouldReveal.current = false;
    // The reader has already started on the filters
    if (document.activeElement && document.activeElement !== document.body) return;
    chipsRef.current?.focus({ preventScroll: true });
    chipsRef.current?.scrollIntoView({ block: 'start' });
  }, [hasAnswer]);
  // Until the answer is here, the rows on the page belong to other filters
  const isStale = isPlaceholderData || settled !== typed.trim();

  /** Each filter in use, with what is left when it is removed. */
  const chips: Array<{ name: string; without: ListChange }> = [
    ...(group === 'all'
      ? []
      : [{ name: getGroupName(group, isRunning), without: { group: 'all' as const } }]),
    ...tambons.map((tambon) => ({
      name: `ตำบล${tambon}`,
      without: { tambons: tambons.filter((other) => other !== tambon) },
    })),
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
    ...(screenerHash
      ? [{ name: `อสม. ${data?.volunteer || 'ที่เลือก'}`, without: { screenerHash: null } }]
      : []),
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
    onChange(change);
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
              onChange({ group: next, ...(!canBeAtRisk(next) && { dimension: null }) });
            }}
          >
            {(['all', ...ELDERLY_LIST_GROUPS] as const).map((key) => (
              <option key={key} value={key}>
                {getGroupName(key, isRunning)}
              </option>
            ))}
          </Choice>
          <UnitChoice {...area} />
          <Choice
            label="หมู่บ้าน"
            value={village ?? ''}
            disabled={!unitCode}
            onChange={(value) =>
              onChange({
                village: value || null,
                // A link keeps a village only beside its unit, which the tambon alone may have left.
                // It is the unit on view already, so the อสม. stays
                ...(value &&
                  unitCode &&
                  units.length !== 1 &&
                  unitOptions.length > 1 && { units: [unitCode], screenerHash }),
              })
            }
          >
            <option value="">{unitCode ? 'ทุกหมู่บ้าน' : 'เลือกหน่วยบริการก่อน'}</option>
            {/* Of a link, or of another year: nobody of it is on the lists */}
            {village && !villages.some((v) => getVillageCode(v) === village) && (
              <option value={village}>{nameVillage(village)}</option>
            )}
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
                  onChange({
                    only: ELDERLY_TRAITS.filter((t) =>
                      t === trait ? e.target.checked : only.includes(t),
                    ),
                  })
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
          <ul
            ref={chipsRef}
            tabIndex={-1}
            aria-label="ตัวกรองที่ใช้อยู่"
            className="flex scroll-mt-4 flex-wrap gap-2 outline-none"
          >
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
              removeFilter({
                group: 'all',
                tambons: [],
                units: [],
                village: null,
                screenerHash: null,
                dimension: null,
                only: [],
              });
            }}
            className="min-h-10 px-2 text-[15px] underline underline-offset-4 hover:text-kram-fill focus-visible:outline-2 focus-visible:outline-kram-fill"
          >
            ล้างตัวกรองทั้งหมด
          </button>
          {screenerHash && (
            <button type="button" onClick={onOpenOverview} className={BUTTON}>
              กลับหน้าภาพรวม
            </button>
          )}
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
                    {keepWords('เลข 1 ถึง 9 คือลำดับของด้าน ช่องสีเข้มพบความเสี่ยง ช่องเส้นประไม่ทราบผล')}
                  </p>
                )}
                <ListTable
                  caption="รายชื่อผู้สูงอายุ"
                  columns={getColumns(isRunning, data.hasLastYear, group === 'all')}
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
