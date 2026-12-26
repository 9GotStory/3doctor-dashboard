import { useMemo } from 'react';
import { describeShare, formatCount, keepWords } from '@/features/overview/format';
import type { PersonalPopulationResponse } from '@/types/api';
import { describeUnitAges, getUnitAges, type UnitAges } from '../population';
import { SMALLEST_SHARE_BASE } from '../vulnerable';
import { AGE_COLORS } from './chart-colors';
import { ChartKey } from './chart-key';

const AGES = [
  { key: 'aged60', name: 'อายุ 60 ปีขึ้นไป' },
  { key: 'aged15To59', name: 'อายุ 15 ถึง 59 ปี' },
  { key: 'under15', name: 'อายุต่ำกว่า 15 ปี' },
] as const;

/** Below `lg` the name and the figure stand above the bar. */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 lg:grid-cols-[210px_minmax(0,1fr)_76px] lg:items-center';

function UnitRow({ unit: { name, known, shares } }: { unit: UnitAges }) {
  return (
    <li className={`${ROW} py-1.5 text-[15px]`}>
      <span>{keepWords(name)}</span>
      {shares ? (
        <>
          <span
            aria-hidden="true"
            className="order-last col-span-2 flex h-3 gap-px overflow-hidden rounded-[3px] lg:order-none lg:col-span-1 lg:h-4"
          >
            {AGES.filter(({ key }) => shares[key] > 0).map(({ key, name: age }) => (
              <span
                key={key}
                title={`${age} ${describeShare(shares[key])}`}
                style={{ flex: `${shares[key]} 0 0`, backgroundColor: AGE_COLORS[key] }}
              />
            ))}
          </span>
          <span className="whitespace-nowrap text-right font-semibold">
            <span className="sr-only">{AGES[0].name} </span>
            {keepWords(describeShare(shares.aged60))}
            <span className="sr-only">
              {AGES.slice(1).map(({ key, name: age }) => ` ${age} ${describeShare(shares[key])}`)}
            </span>
          </span>
        </>
      ) : (
        <span className="whitespace-nowrap text-sm text-kram-soft lg:col-span-2">
          {known === 0 ? 'ไม่มีข้อมูลอายุ' : `มีข้อมูลอายุเพียง ${formatCount(known)} คน`}
        </span>
      )}
    </li>
  );
}

/** Which ages the registry of each service unit holds. */
export function UnitAgesSection({ data }: { data: PersonalPopulationResponse }) {
  const units = useMemo(() => getUnitAges(data), [data]);
  return (
    <section aria-labelledby="unit-ages-heading">
      <h2 id="unit-ages-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ทะเบียนของแต่ละหน่วยบริการมีคนกลุ่มอายุใดบ้าง')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeUnitAges(units))}</p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
        <ChartKey items={AGES.map(({ key, name }) => ({ name, color: AGE_COLORS[key] }))}>
          {keepWords('ตัวเลขคือร้อยละของผู้ที่มีอายุ 60 ปีขึ้นไป')}
        </ChartKey>
        <ul aria-label="สัดส่วนของแต่ละกลุ่มอายุในทะเบียน จำแนกตามหน่วยบริการ" className="mt-3">
          {units.map((unit) => (
            <UnitRow key={unit.code} unit={unit} />
          ))}
        </ul>
        <div aria-hidden="true" className={`text-sm text-kram-soft ${ROW}`}>
          <p className="col-span-2 flex justify-between lg:col-span-1 lg:col-start-2">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </p>
        </div>
        {units.some((unit) => unit.shares === null && unit.known > 0) && (
          <p className="mt-3 text-sm text-kram-soft">
            {keepWords(
              `แถวที่มีข้อมูลอายุไม่ถึง ${SMALLEST_SHARE_BASE} คนแสดงเฉพาะจำนวน เพราะคนเพียงคนเดียวทำให้ร้อยละเปลี่ยนไปมาก`,
            )}
          </p>
        )}
      </div>
    </section>
  );
}
