import type { ElderlyGroup } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { ReportHeader } from '@/features/report/report-header';
import type { ElderlyGroupChoice } from '@/lib/dashboard-view';
import { buildGroupRows, buildHeadline, countPeople, type ElderlyTotal } from '../progress';

/** Everyone on the lists in four groups. A bar opens the list of its group. */
function GroupBars({
  total,
  isRunning,
  selected,
  onSelect,
}: {
  total: ElderlyTotal;
  isRunning: boolean;
  selected: ElderlyGroupChoice | null;
  onSelect: (group: ElderlyGroup) => void;
}) {
  const people = countPeople(total);
  const rows = buildGroupRows(total, isRunning);
  const unknown = people - rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <>
      <ul className="-mx-2 mt-4 lg:mt-5">
        {rows.map(({ group, name, count }) => {
          const percent = (count / people) * 100;
          return (
            <li key={group}>
              <button
                type="button"
                aria-pressed={group === selected}
                disabled={count === 0}
                onClick={() => onSelect(group)}
                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white enabled:hover:bg-white/5 lg:min-h-10 lg:grid-cols-[17rem_minmax(0,1fr)_5.5rem_5.5rem] ${
                  group === selected ? 'ring-1 ring-inset ring-kram-pale' : ''
                }`}
              >
                <span
                  className={`text-[15px] lg:text-right ${group === selected ? 'font-semibold text-white' : 'text-kram-pale'}`}
                >
                  {keepWords(name)}
                </span>
                <span
                  aria-hidden="true"
                  className="col-span-2 row-start-2 h-4 overflow-hidden rounded-full bg-kram-line lg:col-span-1 lg:row-start-auto"
                >
                  <span
                    className={`block h-full rounded-full ${group === 'waiting' ? 'bg-[#8798d6]' : 'bg-[#f4f6fc]'}`}
                    style={{ width: `${percent}%`, minWidth: count > 0 ? 4 : undefined }}
                  />
                </span>
                <span className="whitespace-nowrap text-right font-semibold lg:text-lg">
                  {formatCount(count)} คน
                  <span className="ml-2 text-sm font-normal text-kram-pale lg:hidden">
                    ร้อยละ {percent.toFixed(1)}
                  </span>
                </span>
                <span className="hidden whitespace-nowrap text-[15px] text-kram-pale lg:block">
                  ร้อยละ {percent.toFixed(1)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 max-w-[95ch] text-sm text-kram-pale">
        {keepWords(
          [
            'แต่ละแถบแสดงจำนวนผู้สูงอายุในกลุ่มนั้นเทียบกับผู้สูงอายุทั้งหมดในบัญชี กดที่แถบเพื่อเปิดรายชื่อของกลุ่มนั้น',
            ...(unknown > 0
              ? [`มี ${formatCount(unknown)} คนที่คัดกรองแล้วแต่ข้อมูลผลไม่ครบทุกด้าน จึงไม่อยู่ในกลุ่มใด`]
              : []),
          ].join(' '),
        )}
      </p>
    </>
  );
}

export function ElderlyHeader({
  total,
  selected,
  onSelectGroup,
  ...header
}: {
  total: ElderlyTotal | null;
  unitCount: number;
  year: FiscalYearProgress;
  budgetYear: string;
  updatedAt: string;
  /** The group on the list, if a list is open. */
  selected: ElderlyGroupChoice | null;
  onSelectGroup: (group: ElderlyGroup) => void;
}) {
  return (
    <ReportHeader
      {...header}
      label="ความคืบหน้าของการคัดกรองผู้สูงอายุ"
      lead="อสม. คัดกรองสุขภาพผู้สูงอายุ 9 ด้าน และบันทึกผลแต่ละด้านว่าปกติหรือเสี่ยง"
      headline={buildHeadline(total, header.year)}
    >
      {total && countPeople(total) > 0 && (
        <GroupBars
          total={total}
          isRunning={header.year.isRunning}
          selected={selected}
          onSelect={onSelectGroup}
        />
      )}
    </ReportHeader>
  );
}
