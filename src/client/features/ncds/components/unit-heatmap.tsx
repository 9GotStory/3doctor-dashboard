import { formatCount, formatShortPercent, keepWords } from '@/features/overview/format';
import { NCDS_ITEM_LABELS } from '@/features/overview/roster';
import { getHeatStyle } from '@/features/report/heat-style';
import type { UnitProgress } from '../units';

/** Share done of each item in each unit. Also the table form of the stage chart. */
export function UnitHeatmap({
  units,
  selected,
  onSelect,
}: {
  units: readonly UnitProgress[];
  selected: string;
  onSelect: (code: string) => void;
}) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0.5">
      <caption className="sr-only">ร้อยละของ อสม. ที่ทำแต่ละรายการแล้ว จำแนกตามหน่วยบริการ</caption>
      <thead>
        <tr>
          <th
            scope="col"
            className="w-[120px] pb-1.5 max-[359px]:w-[98px] pr-2 text-left align-bottom text-sm font-semibold sm:w-[178px]"
          >
            หน่วยบริการ
          </th>
          {NCDS_ITEM_LABELS.map((label) => (
            <th key={label} scope="col" className="pb-1.5 align-bottom text-sm font-semibold">
              {/* Six names do not fit side by side on a phone, so they stand upright there */}
              <span className="inline-block max-sm:rotate-180 max-sm:whitespace-nowrap max-sm:[writing-mode:vertical-rl]">
                {keepWords(label)}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {units.map((unit) => {
          const isOn = unit.code === selected;
          return (
            <tr key={unit.code} onClick={() => onSelect(unit.code)} className="cursor-pointer">
              <th scope="row" className="p-0 text-left font-normal">
                <button
                  type="button"
                  aria-pressed={isOn}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(unit.code);
                  }}
                  className={`min-h-10 w-full rounded-md px-1.5 py-1 text-left text-sm leading-tight sm:text-[15px] ${
                    isOn ? 'bg-kram-wash font-semibold' : 'hover:bg-kram-wash'
                  } focus-visible:outline-2 focus-visible:outline-kram-fill`}
                >
                  {unit.name}
                </button>
              </th>
              {unit.itemsDone.map((done, i) => {
                const percent = (done / unit.total) * 100;
                return (
                  <td
                    key={NCDS_ITEM_LABELS[i]}
                    title={`${NCDS_ITEM_LABELS[i]} ทำแล้ว ${formatCount(done)} คน จาก ${formatCount(unit.total)} คน`}
                    style={getHeatStyle(percent)}
                    className={`h-10 rounded text-center text-sm font-medium sm:text-[15px] ${
                      isOn ? 'outline-2 -outline-offset-2 outline-kram-ink' : ''
                    }`}
                  >
                    {formatShortPercent(percent).replace('%', '')}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
