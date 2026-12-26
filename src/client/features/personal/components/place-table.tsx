import { useState } from 'react';
import { formatCount } from '@/features/overview/format';
import {
  BUTTON,
  DownloadButton,
  DownloadError,
  LIST_FRAME,
  ListTable,
  RowTitle,
  SearchBox,
  type Column,
} from '@/features/report/list-parts';
import { useDownload } from '@/features/report/use-download';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import type { PersonalVulnerableResponse } from '@/types/api';
import { COUNTED, getUnitName, type Counts, type GroupRow, type ListFilters } from '../vulnerable';

const FIGURES: ReadonlyArray<readonly [keyof Counts, string]> = [
  ['people', 'ประชากรในทะเบียน'],
  ['aged60', 'อายุ 60 ปีขึ้นไป'],
  ['bedridden', 'ติดเตียง'],
  ['homebound', 'ติดบ้าน'],
  ['dependentsWithoutThreeDoctors', 'ติดบ้านหรือติดเตียงและมีหมอไม่ครบ'],
  ['aged80Alone', 'อายุ 80 ปีขึ้นไปและอยู่คนเดียวตามทะเบียน'],
  ['oskMembers', 'สมาชิก อสค.'],
  ['missingDoctor1', 'ยังไม่มีหมอคนที่ 1'],
  ['missingDoctor2', 'ยังไม่มีหมอคนที่ 2'],
  ['missingDoctor3', 'ยังไม่มีหมอคนที่ 3'],
];

/** The figures of every unit or tambon, with a link to its people and a file of the same totals. */
export function PlaceTable({
  data,
  by,
  onOpenList,
}: {
  data: PersonalVulnerableResponse;
  by: 'unit' | 'tambon';
  onOpenList: (filters: ListFilters) => void;
}) {
  const [search, setSearch] = useState('');
  const { busy, error, run } = useDownload();
  const isUnit = by === 'unit';
  const heading = isUnit ? 'หน่วยบริการ' : 'ตำบล';
  const nameOf = (row: GroupRow) =>
    isUnit ? getUnitName(row) : row.isUnassigned ? row.label : `ต.${row.label}`;
  const text = search.trim().toLowerCase();
  const rows = (isUnit ? data.units : data.tambons).filter((row) =>
    [row.label, nameOf(row), ...(row.isUnassigned ? [] : [row.key])].some((value) =>
      value.toLowerCase().includes(text),
    ),
  );

  function download() {
    return downloadExcel(
      rows.map((row, i) => ({
        ลำดับ: i + 1,
        ...(isUnit && { รหัสหน่วยบริการ: row.isUnassigned ? '-' : row.key }),
        [heading]: row.label,
        ...Object.fromEntries(FIGURES.map(([key, name]) => [`${name} (คน)`, row[key]])),
      })),
      `personal_summary_${by}_${formatLocalDate()}.xlsx`,
      isUnit ? 'สรุปรายหน่วยบริการ' : 'สรุปรายตำบล',
    );
  }

  const columns: [Column<GroupRow>, ...Column<GroupRow>[]] = [
    { name: heading, cell: (row) => <RowTitle name={nameOf(row)} /> },
    ...FIGURES.map(([key, name]) => ({
      // On a phone the label stands next to its count
      name: /\d$/.test(name) ? `${name} (คน)` : name,
      cell: (row: GroupRow) => formatCount(row[key]),
      isNumber: true,
    })),
    {
      name: 'รายชื่อ',
      isPlain: true,
      cell: (row) =>
        // Nobody can be listed by a missing tambon
        row.people > 0 && (isUnit || !row.isUnassigned) ? (
          <button
            type="button"
            className={BUTTON}
            onClick={() =>
              onOpenList({ ...COUNTED, ...(isUnit ? { hospcode: row.key } : { tambon: row.key }) })
            }
          >
            ดูรายชื่อ <span className="sr-only">ของ {nameOf(row)}</span>
          </button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full sm:w-72">
          <SearchBox
            placeholder={isUnit ? 'ชื่อหรือรหัสหน่วยบริการ' : 'ชื่อตำบล'}
            value={search}
            onChange={setSearch}
          />
        </div>
        <DownloadButton
          isBusy={busy !== null}
          disabled={busy !== null || rows.length === 0}
          onClick={() => void run(by, download)}
        >
          ดาวน์โหลดสรุปยอดเป็น Excel
        </DownloadButton>
      </div>
      <DownloadError message={error} />
      <div className={LIST_FRAME}>
        {rows.length > 0 ? (
          <ListTable
            caption={`จำนวนคนในกลุ่มเปราะบางและ 3 หมอ จำแนกตาม${heading}`}
            columns={columns}
            rows={rows}
            getKey={(row) => row.key || 'none'}
          />
        ) : (
          <p role="status" className="px-4 py-9 text-center">
            ไม่พบ{heading}ที่ตรงกับคำค้น
          </p>
        )}
      </div>
    </div>
  );
}
