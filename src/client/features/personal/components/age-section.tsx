import { lazy, useMemo } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from '@/features/report/lazy-chart';
import type { PersonalPopulationResponse } from '@/types/api';
import { countAges, describeAges, describeChildren, getAgeRows, type AgeRow } from '../population';
import { AGE_COLORS } from './chart-colors';
import { ChartKey } from './chart-key';

const AgePyramidChart = lazy(() =>
  import('./age-pyramid-chart').then((m) => ({ default: m.AgePyramidChart })),
);

const ROW_HEIGHT = 22;
const AXIS_HEIGHT = 34;
/** The line above the chart that says which side is which. */
const SIDES_HEIGHT = 23;

/** The chart in figures, for screen readers. */
function AgeTable({ rows }: { rows: readonly AgeRow[] }) {
  const hasUnstated = rows.some((row) => row.unstated > 0);
  return (
    <div className="sr-only">
      <table>
        <caption>จำนวนประชากรในทะเบียน จำแนกตามช่วงอายุและเพศ</caption>
        <thead>
          <tr>
            <th scope="col">อายุ</th>
            <th scope="col">ชาย (คน)</th>
            <th scope="col">หญิง (คน)</th>
            {hasUnstated && <th scope="col">ไม่ระบุเพศ (คน)</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.from}>
              <th scope="row">{row.longName}</th>
              <td>{formatCount(row.male)}</td>
              <td>{formatCount(row.female)}</td>
              {hasUnstated && <td>{formatCount(row.unstated)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AgeFact({ people, children }: { people: number; children: string }) {
  return (
    <li>
      <span className="block text-[22px] font-semibold leading-snug">{formatCount(people)} คน</span>
      <span className="text-[15px] text-kram-soft">{keepWords(children)}</span>
    </li>
  );
}

/** How old the people in the registry are. */
export function AgeSection({ data }: { data: PersonalPopulationResponse }) {
  const rows = useMemo(() => getAgeRows(data), [data]);
  const height = rows.length * ROW_HEIGHT + AXIS_HEIGHT;
  return (
    <section aria-labelledby="ages-heading">
      <h2 id="ages-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        ประชากรในทะเบียนมีโครงสร้างอายุอย่างไร
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeAges(data))}</p>
      {data.people > data.unknownAge && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
          <div className="min-w-0 px-3.5 py-4 sm:px-5">
            <ChartKey
              items={[
                { name: 'อายุ 60 ปีขึ้นไป', color: AGE_COLORS.aged60 },
                { name: 'อายุต่ำกว่า 60 ปี', color: AGE_COLORS.aged15To59 },
              ]}
            >
              แกนตั้งคือช่วงอายุ (ปี) แกนนอนคือจำนวนคน
            </ChartKey>
            <div className="mt-3">
              <LazyChart height={height + SIDES_HEIGHT}>
                <div aria-hidden="true">
                  <AgePyramidChart rows={rows} height={height} />
                </div>
              </LazyChart>
              <AgeTable rows={rows} />
            </div>
          </div>
          <div className="min-w-0 border-t border-kram-rule px-3.5 py-4 sm:px-5 lg:border-l lg:border-t-0">
            <h3 className="mb-3 text-[17px] font-semibold">
              {keepWords('ผู้สูงอายุและผู้ที่ใกล้จะเป็นผู้สูงอายุ')}
            </h3>
            <ul className="space-y-3">
              <AgeFact people={countAges(data, 60)}>มีอายุ 60 ปีขึ้นไป</AgeFact>
              <AgeFact people={countAges(data, 80)}>มีอายุ 80 ปีขึ้นไป</AgeFact>
              <AgeFact people={countAges(data, 55, 55)}>
                มีอายุ 55 ถึง 59 ปี และจะมีอายุครบ 60 ปีภายใน 5 ปี
              </AgeFact>
            </ul>
            <p className="mt-4 text-sm text-kram-soft">{keepWords(describeChildren(data))}</p>
          </div>
        </div>
      )}
    </section>
  );
}
