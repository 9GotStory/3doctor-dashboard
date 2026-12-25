import { useMemo, useState } from 'react';
import type { DashboardUnitOption, ElderlySummaryResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { formatVillageName, UNKNOWN_VILLAGE_NAME, type Village } from '@/features/report/villages';
import { formatUnitName } from '@/lib/unit';
import { countPeople, getGroupName } from '../progress';
import type { ElderlySummaryUnit } from '../units';
import { useDownload } from '../use-download';
import { takePage, usePage } from '../use-page';
import { downloadVillageSheet } from '../work-sheets';
import {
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
import type { ListChange } from './people-list';
import { PriorityNote } from './volunteer-list';

type Work = ElderlySummaryUnit['withoutVillage'];

interface Row extends Work {
  key: string;
  name: string;
  unitCode: string;
  unitName: string;
  /** `null` for the people whose village is unknown. */
  place: Village | null;
}

/** Most people waiting first; people whose village is unknown stand last. */
function buildRows(units: readonly ElderlySummaryUnit[]): Row[] {
  return units
    .flatMap(({ unitCode, unitName, villages, withoutVillage }): Row[] => {
      const unit = { unitCode, unitName: unitCode ? formatUnitName(unitName) : unitName };
      return [
        ...villages.map((v) => ({
          ...v,
          ...unit,
          key: `${unitCode}|${v.tambon}|${v.villageNo}`,
          name: formatVillageName(v, true),
          place: v,
        })),
        { ...withoutVillage, ...unit, key: unitCode, name: UNKNOWN_VILLAGE_NAME, place: null },
      ];
    })
    .filter((row) => countPeople(row) > 0)
    .toSorted(
      (a, b) =>
        Number(a.place === null) - Number(b.place === null) ||
        b.waiting - a.waiting ||
        a.name.localeCompare(b.name, 'th', { numeric: true }),
    );
}

/** One row per village with the work sheet of the people who wait there. */
export function VillageList({
  tambons,
  units,
  unitOptions,
  summaryUnits,
  registryStatus,
  budgetYear,
  isRunning,
  isStale,
  onChange,
  onOpenVillage,
}: {
  tambons: string[];
  units: string[];
  unitOptions: readonly DashboardUnitOption[];
  summaryUnits: readonly ElderlySummaryUnit[];
  registryStatus: ElderlySummaryResponse['registryStatus'];
  budgetYear: string;
  isRunning: boolean;
  /** The figures still belong to the area chosen before. */
  isStale: boolean;
  onChange: (change: ListChange, history: 'push' | 'replace') => void;
  onOpenVillage: (unitCode: string, village: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const search = typed.trim().toLowerCase();
  const area = { budgetYear, tambons, units };
  const download = useDownload();
  const [page, setPage] = usePage(JSON.stringify([search, area]));
  const rows = useMemo(() => buildRows(summaryUnits), [summaryUnits]);
  const found = rows.filter((row) =>
    [row.name, row.unitName].some((text) => text.toLowerCase().includes(search)),
  );
  const shown = takePage(found, page);
  const villages = found.filter((row) => row.place !== null).length;

  const columns: readonly [Column<Row>, ...Column<Row>[]] = [
    {
      name: 'หมู่บ้านและหน่วยบริการ',
      cell: (row) => (
        <RowTitle
          name={row.place ? <VillageName village={row.place} /> : row.name}
          note={row.unitName}
        />
      ),
    },
    {
      name: `${getGroupName('waiting', isRunning)} (คน)`,
      isNumber: true,
      cell: (row) => formatCount(row.waiting),
    },
    {
      name: 'ในจำนวนนี้ ควรคัดกรองก่อน (คน)',
      isNumber: true,
      cell: (row) => formatCount(row.priority),
    },
    {
      name: 'ในจำนวนนี้ อายุ 80 ปีขึ้นไป (คน)',
      isNumber: true,
      cell: (row) => formatCount(row.aged80),
    },
    {
      name: 'อสม. ผู้รับผิดชอบผู้ที่รอ (คน)',
      isNumber: true,
      cell: (row) => formatCount(row.volunteers),
    },
    {
      name: 'คัดกรองแล้ว (คน)',
      isNumber: true,
      cell: (row) => formatCount(row.screened),
    },
    {
      name: 'รายชื่อและใบงาน',
      isPlain: true,
      cell: ({ key, name, place, unitCode, unitName, waiting }) => {
        if (waiting === 0) return <span className="text-kram-soft">ไม่มีงานค้าง</span>;
        if (!place) return <span className="text-kram-soft">ไม่มีใบงาน</span>;
        return (
          <span className="flex flex-wrap gap-2">
            {unitCode && (
              <button
                type="button"
                onClick={() => onOpenVillage(unitCode, `${place.tambon}|${place.villageNo}`)}
                className="min-h-10 rounded-lg border border-kram-control bg-white px-4 text-[15px] hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
              >
                ดูรายชื่อ <span className="sr-only">ของ {name}</span>
              </button>
            )}
            <DownloadButton
              of={`${name} ${unitName}`}
              isBusy={download.busy === key}
              disabled={download.busy !== null || isStale}
              onClick={() =>
                download.run(key, () => downloadVillageSheet(area, { unitCode, ...place }))
              }
            >
              ใบงาน Excel
            </DownloadButton>
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className={FILTER_FRAME}>
        <div className={FILTER_GRID}>
          <SearchBox placeholder="หมู่บ้าน ตำบล หรือหน่วยบริการ" value={typed} onChange={setTyped} />
          <UnitChoice
            options={unitOptions}
            units={units}
            onChange={(next) => onChange({ units: next }, 'replace')}
          />
        </div>
      </div>
      <p aria-live="polite" className="text-[17px]">
        พบหมู่บ้าน <b className="font-semibold">{formatCount(villages)}</b> แห่ง
        {villages > 1 &&
          keepWords(` เรียงจากแห่งที่มีผู้${isRunning ? 'รอคัดกรอง' : 'ไม่ได้รับการคัดกรอง'}มากที่สุด`)}
      </p>
      <DownloadError message={download.error} />
      <div className={LIST_FRAME}>
        <PriorityNote status={registryStatus} />
        {found.length === 0 ? (
          <p className="px-4 py-10 text-center text-kram-soft">
            ไม่พบหมู่บ้านที่ตรงกับเงื่อนไข โปรดเลือกหน่วยบริการอื่นหรือตรวจสอบคำค้นหา
          </p>
        ) : (
          <ListTable
            caption="หมู่บ้านและจำนวนผู้สูงอายุ"
            columns={columns}
            rows={shown.rows}
            getKey={(row) => row.key}
          />
        )}
        <Pager page={shown.page} pages={shown.pages} onChange={setPage} />
      </div>
    </div>
  );
}
