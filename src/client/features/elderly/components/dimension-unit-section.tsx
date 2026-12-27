import { useMemo, useState } from 'react';
import { ELDERLY_DIMENSIONS } from '@shared/index';
import {
  formatCount,
  formatShortPercent,
  keepWords,
  NO_DATA_LABEL,
} from '@/features/overview/format';
import { HeatCell, HeatScale } from '@/features/report/heat-cell';
import { useMediaQuery } from '@/hooks/use-media-query';
import { buildUnitRisks, type UnitRisks } from '../result-units';
import { getShareScale, type ResultsUnit } from '../results';

/** Blocks make a long page on a phone. */
const FIRST_BLOCKS = 5;

/** Opens the list of the people at risk in one dimension of one unit. */
type OpenCell = (unitCode: string, dimension: number) => void;

function Cell({
  unit,
  index,
  scale,
  showsName = false,
  onOpen,
}: {
  unit: UnitRisks;
  index: number;
  scale: number;
  /** In a block, where no column heading names the dimension. */
  showsName?: boolean;
  onOpen: OpenCell;
}) {
  const { risk, known, percent } = unit.cells[index] ?? { risk: 0, known: 0, percent: null };
  const name = ELDERLY_DIMENSIONS[index] ?? '';
  const figure =
    known === 0 ? '–' : percent === null ? `${formatCount(risk)} คน` : formatShortPercent(percent);
  const label =
    known === 0
      ? `${unit.name} ด้าน${name} ${NO_DATA_LABEL}`
      : `${unit.name} ด้าน${name} ${percent === null ? '' : `${figure} `}พบความเสี่ยง ${formatCount(risk)} จาก ${formatCount(known)} คน`;
  return (
    <HeatCell
      figure={figure}
      label={label}
      // Too few people for a colour to be compared with the other units
      percent={unit.isSmall ? null : percent}
      scale={scale}
      name={showsName ? name : undefined}
      onOpen={risk > 0 ? () => onOpen(unit.code, index + 1) : undefined}
    />
  );
}

const describePeople = ({ screened, people }: UnitRisks) =>
  `คัดกรองแล้ว ${formatCount(screened)} คน${people < screened ? ` ทราบผล ${formatCount(people)} คน` : ''}`;

function HeatTable({
  units,
  scale,
  onOpen,
}: {
  units: readonly UnitRisks[];
  scale: number;
  onOpen: OpenCell;
}) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0.5">
      <caption className="sr-only">
        ร้อยละของผู้ที่คัดกรองแล้วซึ่งพบความเสี่ยงในแต่ละด้าน จำแนกตามหน่วยบริการ
      </caption>
      <thead>
        <tr>
          <th
            scope="col"
            className="w-[190px] pb-1.5 pr-2 text-left align-bottom text-sm font-semibold"
          >
            หน่วยบริการ
          </th>
          {ELDERLY_DIMENSIONS.map((name) => (
            <th
              key={name}
              scope="col"
              className="px-0.5 pb-1.5 align-bottom text-sm font-semibold leading-tight"
            >
              {keepWords(name)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {units.map((unit) => (
          <tr key={unit.code}>
            <th scope="row" className="py-0.5 pr-2 text-left text-[15px] font-normal leading-tight">
              {unit.name}
              <span className="block text-sm text-kram-soft">{describePeople(unit)}</span>
            </th>
            {ELDERLY_DIMENSIONS.map((name, i) => (
              <td key={name} className="h-12 p-0">
                <Cell unit={unit} index={i} scale={scale} onOpen={onOpen} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HeatBlocks({
  units,
  scale,
  onOpen,
}: {
  units: readonly UnitRisks[];
  scale: number;
  onOpen: OpenCell;
}) {
  const [showsAll, setShowsAll] = useState(false);
  return (
    <>
      <ul className="space-y-5">
        {(showsAll ? units : units.slice(0, FIRST_BLOCKS)).map((unit) => (
          <li key={unit.code}>
            <h3 className="text-[15px] font-semibold">
              {unit.name}{' '}
              <span className="block text-sm font-normal text-kram-soft">
                {describePeople(unit)}
              </span>
            </h3>
            <ul className="mt-1.5 grid grid-cols-3 gap-1">
              {ELDERLY_DIMENSIONS.map((name, i) => (
                <li key={name}>
                  <Cell unit={unit} index={i} scale={scale} showsName onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {units.length > FIRST_BLOCKS && (
        <button
          type="button"
          aria-expanded={showsAll}
          onClick={() => setShowsAll(!showsAll)}
          className="mt-4 min-h-10 w-full rounded-lg border border-kram-control bg-white px-4 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
        >
          {showsAll ? `แสดง ${FIRST_BLOCKS} แห่งแรก` : `แสดงทั้ง ${formatCount(units.length)} แห่ง`}
        </button>
      )}
    </>
  );
}

/** Which service unit finds which dimension more often than the others. */
export function DimensionUnitSection({
  units: results,
  onOpen,
}: {
  units: readonly ResultsUnit[];
  onOpen: OpenCell;
}) {
  // Nine named columns need the room
  const isWide = useMediaQuery('(min-width: 1024px)');
  const { units } = useMemo(() => buildUnitRisks(results), [results]);
  const scale = useMemo(
    () =>
      getShareScale(
        units.filter((u) => !u.isSmall).flatMap((u) => u.cells.map((cell) => cell.percent)),
      ),
    [units],
  );
  // With several units on view as well: one row alone compares nothing
  if (units.length < 2) return null;
  const isComparable = units.some((unit) => !unit.isSmall);
  const Heat = isWide ? HeatTable : HeatBlocks;
  return (
    <section aria-labelledby="elderly-dimension-units-heading">
      <h2 id="elderly-dimension-units-heading" className="text-xl font-semibold lg:text-2xl">
        ความเสี่ยงรายหน่วยบริการ
      </h2>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3 py-4 sm:px-5">
        {isComparable && (
          <div className="mb-3">
            <HeatScale label="พบความเสี่ยง (%)" scale={scale} />
          </div>
        )}
        <Heat units={units} scale={scale} onOpen={onOpen} />
      </div>
    </section>
  );
}
