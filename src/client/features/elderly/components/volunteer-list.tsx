import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SCREENER_STATES, type ScreenerState } from '@shared/index';
import type { ElderlyVolunteersResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { ReportError } from '@/features/report/report-states';
import { formatVillageName, UNKNOWN_VILLAGE_NAME, type Village } from '@/features/report/villages';
import { formatUnitName } from '@/lib/unit';
import { getGroupName, nameWaitingPeople } from '../progress';
import { elderlyVolunteersQueryOptions } from '../queries';
import { getVolunteerSteps } from '../units';
import { useDownload } from '@/features/report/use-download';
import { takePage, usePage } from '@/features/report/use-page';
import { downloadVolunteerSheet } from '../work-sheets';
import {
  Blank,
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
import { PriorityNote, UnitChoice, VillageName, type ListArea } from './list-parts';

interface Row {
  hash: string;
  name: string;
  unitCode: string;
  unitName: string;
  village: Village | null;
  /** The village in words, for the search and where there is none. */
  place: string;
  waiting: number;
  priority: number;
  /** `null` for people without an อสม. */
  screened: number | null;
  state: ScreenerState | null;
}

function buildRows({ volunteers, withoutVolunteer }: ElderlyVolunteersResponse): Row[] {
  const nameUnit = (code: string, name: string) => (code ? formatUnitName(name) : name);
  return [
    ...volunteers.map(({ screenerHash, village, ...v }) => ({
      ...v,
      hash: screenerHash,
      unitName: nameUnit(v.unitCode, v.unitName),
      village,
      place: village ? formatVillageName(village, true) : UNKNOWN_VILLAGE_NAME,
    })),
    ...withoutVolunteer.map(({ screenerHash, ...v }) => ({
      ...v,
      hash: screenerHash,
      name: v.name || 'ไม่มีชื่อ อสม. ผู้รับผิดชอบ',
      unitName: nameUnit(v.unitCode, v.unitName),
      village: null,
      place: '',
      screened: null,
      state: null,
    })),
  ];
}

const isFound = (row: Row, search: string) =>
  [row.name, row.unitName, row.place].some((text) => text.toLowerCase().includes(search));

/** One row per อสม. with the work sheet of the people who wait for them. */
export function VolunteerList({ state, ...area }: ListArea & { state: ScreenerState | null }) {
  const { tambons, units, budgetYear, isRunning, onChange } = area;
  const [typed, setTyped] = useState('');
  const search = typed.trim().toLowerCase();
  const { data, error, isPlaceholderData, refetch } = useQuery(
    elderlyVolunteersQueryOptions(budgetYear, tambons, units),
  );
  const download = useDownload();
  const [page, setPage] = usePage(JSON.stringify([state, search, budgetYear, tambons, units]));
  const rows = useMemo(() => (data ? buildRows(data) : []), [data]);
  const found = rows.filter(
    (row) => (state === null || row.state === state) && (search === '' || isFound(row, search)),
  );
  const shown = takePage(found, page);
  const steps = getVolunteerSteps(isRunning);
  const volunteers = found.filter((row) => row.state !== null).length;
  const unnamed = found.reduce((sum, row) => sum + (row.state === null ? row.waiting : 0), 0);

  const columns: readonly [Column<Row>, ...Column<Row>[]] = [
    { name: 'อสม. และหน่วยบริการ', cell: (row) => <RowTitle name={row.name} note={row.unitName} /> },
    {
      name: 'หมู่บ้าน',
      cell: (row) =>
        row.village ? (
          <VillageName village={row.village} />
        ) : (
          row.place || <Blank>ไม่มีชื่อ อสม.</Blank>
        ),
    },
    {
      name: `${getGroupName('waiting', isRunning)} (คน)`,
      isNumber: true,
      cell: (row) => formatCount(row.waiting),
    },
    {
      name: 'ในจำนวนนี้ ควรได้รับการคัดกรองก่อน (คน)',
      isNumber: true,
      cell: (row) => formatCount(row.priority),
    },
    {
      name: 'คัดกรองแล้ว (คน)',
      isNumber: true,
      cell: (row) =>
        row.screened === null ? <Blank>ไม่มีชื่อ อสม.</Blank> : formatCount(row.screened),
    },
    {
      name: 'สถานะ',
      cell: (row) => {
        const step = steps.find((s) => s.key === row.state);
        return step ? keepWords(step.short) : <Blank>ไม่มีชื่อ อสม.</Blank>;
      },
    },
    {
      name: 'ใบงาน',
      isPlain: true,
      cell: (row) =>
        row.waiting > 0 ? (
          <DownloadButton
            of={`${row.name} ${row.unitName}`}
            isBusy={download.busy === row.hash}
            disabled={download.busy !== null || isPlaceholderData}
            onClick={() =>
              download.run(row.hash, () =>
                downloadVolunteerSheet(area, { unitCode: row.unitCode, screenerHash: row.hash }),
              )
            }
          >
            ใบงาน Excel
          </DownloadButton>
        ) : (
          <span className="text-kram-soft">{isRunning ? 'ไม่มีงานค้าง' : 'คัดกรองครบแล้ว'}</span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className={FILTER_FRAME}>
        <div className={FILTER_GRID}>
          <SearchBox placeholder="ชื่อ อสม. หมู่บ้าน หรือหน่วยบริการ" value={typed} onChange={setTyped} />
          <UnitChoice {...area} />
          <Choice
            label="สถานะของ อสม."
            value={state ?? ''}
            onChange={(value) =>
              onChange({ state: SCREENER_STATES.find((key) => key === value) ?? null })
            }
          >
            <option value="">ทุกสถานะ</option>
            {steps.map((step) => (
              <option key={step.key} value={step.key}>
                {step.short}
              </option>
            ))}
          </Choice>
        </div>
      </div>
      {data ? (
        <>
          <p aria-live="polite" className="text-[17px]">
            {isPlaceholderData ? (
              'กำลังโหลดรายชื่อ อสม.…'
            ) : (
              <>
                พบ อสม. <b className="font-semibold">{formatCount(volunteers)}</b> คน
                {unnamed > 0 &&
                  keepWords(
                    ` และ${nameWaitingPeople(isRunning)}ที่ไม่มีชื่อ อสม. หรือหน่วยบริการ ${formatCount(unnamed)} คน`,
                  )}
              </>
            )}
          </p>
          <DownloadError message={download.error} />
          <div
            aria-busy={isPlaceholderData}
            className={`${LIST_FRAME} ${isPlaceholderData ? 'opacity-50' : ''}`}
          >
            <PriorityNote status={data.registryStatus} />
            {found.length === 0 ? (
              <p className="px-4 py-10 text-center text-kram-soft">
                ไม่พบ อสม. ที่ตรงกับเงื่อนไข โปรดเปลี่ยนตัวกรองหรือคำค้นหา
              </p>
            ) : (
              <ListTable
                caption="รายชื่อ อสม. และจำนวนงาน"
                columns={columns}
                rows={shown.rows}
                getKey={(row) => row.hash}
              />
            )}
            <Pager page={shown.page} pages={shown.pages} onChange={setPage} />
          </div>
        </>
      ) : error ? (
        <ReportError message={error.message} onRetry={refetch} />
      ) : (
        <p role="status" className="py-8 text-center text-kram-soft">
          กำลังโหลดรายชื่อ อสม.…
        </p>
      )}
    </div>
  );
}
