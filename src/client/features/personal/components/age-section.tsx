import { lazy, useMemo } from 'react';
import { formatCount, formatShare, keepWords } from '@/features/overview/format';
import { LazyChart } from '@/features/report/lazy-chart';
import type { PersonalPopulationResponse } from '@/types/api';
import { countAges, countOlder, getAgeRows, type AgeRow } from '../population';
import { AGE_COLORS, UNDER60_COLOR } from './chart-colors';
import { ChartKey } from './chart-key';
import { Fact } from './fact';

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

/** How old the people in the registry are. */
export function AgeSection({ data }: { data: PersonalPopulationResponse }) {
  const rows = useMemo(() => getAgeRows(data), [data]);
  const height = rows.length * ROW_HEIGHT + AXIS_HEIGHT;
  const { known, aged60, percent } = countOlder(data);
  return (
    <section aria-labelledby="ages-heading">
      <h2 id="ages-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        โครงสร้างอายุของประชากรในทะเบียน
      </h2>
      {known === 0 ? (
        <p className="mt-1">ทะเบียนไม่มีปีเกิดที่ใช้ได้</p>
      ) : (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
          <div className="min-w-0 px-3.5 py-4 sm:px-5">
            <h3 className="mb-2 text-[17px] font-semibold">
              {keepWords(`ประชากรที่ทราบอายุ ${formatCount(known)} คน`)}
            </h3>
            <ChartKey
              items={[
                { name: 'อายุ 60 ปีขึ้นไป', color: AGE_COLORS.aged60 },
                { name: 'อายุต่ำกว่า 60 ปี', color: UNDER60_COLOR },
              ]}
            />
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
              {keepWords('ผู้สูงอายุและผู้ที่ใกล้เป็นผู้สูงอายุ')}
            </h3>
            <ul className="space-y-3">
              <Fact count={aged60} unit="คน">
                {`อายุ 60 ปีขึ้นไป${percent === null ? '' : ` (${formatShare(percent)})`}`}
              </Fact>
              <Fact count={countAges(data, 80)} unit="คน">
                อายุ 80 ปีขึ้นไป
              </Fact>
              <Fact count={countAges(data, 55, 55)} unit="คน">
                อายุ 55 ถึง 59 ปี
              </Fact>
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
