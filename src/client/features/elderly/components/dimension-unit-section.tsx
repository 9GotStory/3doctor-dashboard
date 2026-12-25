import { useMemo, useState } from 'react';
import { ELDERLY_DIMENSIONS } from '@shared/index';
import {
  formatCount,
  formatShortPercent,
  keepWords,
  NO_DATA_LABEL,
} from '@/features/overview/format';
import { getHeatStyle } from '@/features/report/heat-style';
import { useMediaQuery } from '@/hooks/use-media-query';
import { MIN_GROUP } from '../group-coverage';
import { buildUnitRisks, describeUnitRisks, MIN_UNIT, type UnitRisks } from '../result-units';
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
      : `${unit.name} ด้าน${name} ${percent === null ? '' : `${figure} `}พบความเสี่ยง ${formatCount(risk)} คน จาก ${formatCount(known)} คน`;
  // Too few people for a colour to be compared with the other units
  // Rounded like the figure, so that equal figures have one colour
  const style =
    unit.isSmall || percent === null ? undefined : getHeatStyle(Math.round(percent), scale);
  const look = `flex size-full min-h-12 flex-col items-center justify-center rounded px-1 py-1 text-[15px] font-medium ${style ? '' : 'border border-kram-rule bg-white'}`;
  const content = (
    <>
      {showsName && (
        <span className="text-center text-sm font-normal leading-tight">{keepWords(name)}</span>
      )}
      {figure}
    </>
  );
  if (risk === 0) {
    return (
      <span title={label} className={look} style={style}>
        <span className="sr-only">{label}</span>
        <span aria-hidden="true" className="contents">
          {content}
        </span>
      </span>
    );
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={`${label} ดูรายชื่อ`}
      onClick={() => onOpen(unit.code, index + 1)}
      className={`${look} hover:outline-2 hover:-outline-offset-2 hover:outline-kram-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-kram-ink`}
      style={style}
    >
      {content}
    </button>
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
          {showsAll
            ? `แสดงเฉพาะ ${FIRST_BLOCKS} แห่งแรก`
            : `แสดงหน่วยบริการทั้ง ${formatCount(units.length)} แห่ง`}
        </button>
      )}
    </>
  );
}

function ScaleLegend({ scale }: { scale: number }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-kram-soft">
      {keepWords('พบความเสี่ยงร้อยละ')} 0
      <span aria-hidden="true" className="flex gap-0.5">
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((step) => (
          <span
            key={step}
            className="h-3.5 w-6 rounded-sm"
            style={{ background: getHeatStyle(step * scale, scale).background }}
          />
        ))}
      </span>
      {scale}
    </p>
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
  const { units, withoutUnit } = useMemo(() => buildUnitRisks(results), [results]);
  const scale = useMemo(
    () =>
      getShareScale(
        units.filter((u) => !u.isSmall).flatMap((u) => u.cells.map((cell) => cell.percent)),
      ),
    [units],
  );
  if (units.length < 2) return null;
  const isComparable = units.some((unit) => !unit.isSmall);
  const Heat = isWide ? HeatTable : HeatBlocks;
  const notes = [
    ...(units.some((unit) => unit.isSmall)
      ? [`หน่วยบริการที่ทราบผลไม่ถึง ${MIN_UNIT} คนอยู่ท้ายสุดและไม่ลงสี เพราะมีจำนวนน้อยเกินกว่าจะเทียบกับแห่งอื่น`]
      : []),
    ...(units.some((unit) => unit.cells.some((c) => c.known > 0 && c.percent === null))
      ? [`ช่องที่ทราบผลไม่ถึง ${MIN_GROUP} คนแสดงเป็นจำนวนคน`]
      : []),
    ...(withoutUnit > 0
      ? [`ไม่รวมผู้ที่คัดกรองแล้วแต่ยังไม่ทราบหน่วยบริการ ${formatCount(withoutUnit)} คน`]
      : []),
  ];
  return (
    <section aria-labelledby="elderly-dimension-units-heading">
      <h2 id="elderly-dimension-units-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('หน่วยบริการใดพบความเสี่ยงด้านใดมากกว่าหน่วยบริการอื่น')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeUnitRisks(units))}</p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3 py-4 sm:px-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <p className="max-w-[70ch] flex-1 basis-72 text-sm text-kram-soft">
            {keepWords(
              'ตัวเลขคือร้อยละของผู้ที่คัดกรองแล้วในหน่วยบริการนั้นซึ่งพบความเสี่ยงในแต่ละด้าน กดที่ช่องเพื่อเปิดรายชื่อ',
            )}
          </p>
          {isComparable && <ScaleLegend scale={scale} />}
        </div>
        <Heat units={units} scale={scale} onOpen={onOpen} />
        {notes.length > 0 && (
          <p className="mt-3 text-sm text-kram-soft">{keepWords(notes.join(' '))}</p>
        )}
      </div>
    </section>
  );
}
