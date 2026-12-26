import { useState } from 'react';
import { formatCount, formatShortPercent, keepWords } from '@/features/overview/format';
import { HeatCell, HeatScale } from '@/features/report/heat-cell';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { PersonalCompletenessResponse } from '@/types/api';
import {
  COLUMNS,
  describeMissing,
  getMissingRows,
  type MissingCell,
  type MissingRow,
} from '../completeness';
import { SMALLEST_SHARE_BASE, type ListFilters } from '../vulnerable';
import { ShowAll } from './show-all';

/** Blocks make a long page on a phone. */
const FIRST_BLOCKS = 5;

interface HeatProps {
  rows: readonly MissingRow[];
  onOpenList: (filters: ListFilters) => void;
}

const describeNobody = ({ counter }: MissingCell['column']) =>
  counter === 'หลัง' ? 'ไม่มีบ้านที่นับได้' : 'ไม่มีผู้ที่มีอายุในช่วงนี้';

function Cell({
  unitName,
  cell: { column, missing, base, percent, filters },
  showsName = false,
  onOpenList,
}: {
  unitName: string;
  cell: MissingCell;
  /** In a block, where no column heading says what is missing. */
  showsName?: boolean;
  onOpenList: HeatProps['onOpenList'];
}) {
  const count = `${formatCount(missing)} ${column.counter}`;
  const figure = base === 0 ? '–' : percent === null ? count : formatShortPercent(percent);
  const amount =
    base === 0
      ? describeNobody(column)
      : `${percent === null ? '' : `${figure} จำนวน `}${count} จาก ${formatCount(base)} ${column.counter}`;
  return (
    <HeatCell
      figure={figure}
      label={`${unitName} ${column.missing} ${amount}`}
      percent={percent}
      name={showsName ? column.missing : undefined}
      marksLinks
      onOpen={filters ? () => onOpenList(filters) : undefined}
    />
  );
}

function HeatTable({ rows, onOpenList }: HeatProps) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0.5">
      <caption className="sr-only">
        ร้อยละของประชากรในทะเบียนที่ยังไม่มีข้อมูลแต่ละช่อง จำแนกตามหน่วยบริการ
      </caption>
      <thead>
        <tr className="align-bottom text-sm font-semibold leading-tight">
          <th scope="col" className="w-[200px] pb-1.5 pr-2 text-left">
            หน่วยบริการ
          </th>
          {COLUMNS.map(({ field, missing }) => (
            <th key={field} scope="col" className="px-1 pb-1.5">
              {keepWords(missing)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.code}>
            <th scope="row" className="py-0.5 pr-2 text-left text-[15px] font-normal leading-tight">
              {keepWords(row.name)}
              <span className="block text-sm text-kram-soft">
                {keepWords(`${formatCount(row.people)} คน`)}
              </span>
            </th>
            {row.cells.map((cell) => (
              <td key={cell.column.field} className="h-12 p-0">
                <Cell unitName={row.name} cell={cell} onOpenList={onOpenList} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HeatBlocks({ rows, onOpenList }: HeatProps) {
  const [showsAll, setShowsAll] = useState(false);
  return (
    <>
      <ul className="space-y-5">
        {(showsAll ? rows : rows.slice(0, FIRST_BLOCKS)).map((row) => (
          <li key={row.code}>
            <h3 className="text-[15px] font-semibold">
              {keepWords(row.name)}{' '}
              <span className="text-sm font-normal text-kram-soft">
                {keepWords(`${formatCount(row.people)} คน`)}
              </span>
            </h3>
            <ul className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-4">
              {row.cells.map((cell) => (
                <li key={cell.column.field}>
                  <Cell unitName={row.name} cell={cell} showsName onOpenList={onOpenList} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <ShowAll
        what="หน่วยบริการ"
        counter="แห่ง"
        first={FIRST_BLOCKS}
        total={rows.length}
        showsAll={showsAll}
        onToggle={() => setShowsAll(!showsAll)}
      />
    </>
  );
}

/** Which unit lacks which field. */
export function UnitMissingSection({
  data,
  onOpenList,
}: {
  data: PersonalCompletenessResponse;
  onOpenList: HeatProps['onOpenList'];
}) {
  // Seven named columns need the room
  const isWide = useMediaQuery('(min-width: 1024px)');
  const rows = getMissingRows(data);
  const Heat = isWide ? HeatTable : HeatBlocks;
  const cells = rows.flatMap((row) => row.cells);
  const notes = [
    'ช่องการจัดกลุ่มคิดจากผู้ที่มีอายุ 60 ถึง 64 ปี ช่อง อสค. คิดจากจำนวนบ้านในทะเบียน ช่องอื่นคิดจากประชากรทุกคนของหน่วยบริการในทะเบียน',
    'บ้านที่ไม่มีบันทึกสมาชิก อสค. อาจไม่มีสมาชิกจริงหรือยังไม่ได้บันทึก',
    ...(cells.some((cell) => cell.base === 0)
      ? ['เครื่องหมาย – หมายถึงไม่มีผู้ที่มีอายุในช่วงนั้น หรือไม่มีบ้านที่นับได้']
      : []),
    ...(cells.some((cell) => cell.base > 0 && cell.percent === null)
      ? [
          `ช่องที่คิดจากจำนวนไม่ถึง ${SMALLEST_SHARE_BASE} แสดงเป็นจำนวนและไม่ลงสี เพราะคนหรือบ้านเพียงรายเดียวทำให้ร้อยละเปลี่ยนไปมาก`,
        ]
      : []),
  ];
  return (
    <section aria-labelledby="unit-missing-heading">
      <h2 id="unit-missing-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('หน่วยบริการใดยังบันทึกช่องใดไม่ครบ')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeMissing(rows))}</p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <p className="max-w-[70ch] flex-1 basis-72 text-sm text-kram-soft">
            {keepWords(
              `ตัวเลขคือร้อยละที่ยังไม่มีข้อมูล สียิ่งเข้มหมายถึงยังขาดมาก${cells.some((cell) => cell.filters) ? ' กดที่ตัวเลขที่ขีดเส้นใต้เพื่อเปิดรายชื่อ' : ''}`,
            )}
          </p>
          <HeatScale label="ยังไม่มีข้อมูลร้อยละ" scale={100} />
        </div>
        <Heat rows={rows} onOpenList={onOpenList} />
        <p className="mt-3 max-w-[110ch] text-sm text-kram-soft">{keepWords(notes.join(' '))}</p>
      </div>
    </section>
  );
}
