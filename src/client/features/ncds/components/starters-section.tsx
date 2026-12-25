import { lazy, useMemo, type ReactNode } from 'react';
import { formatCount } from '@/features/overview/format';
import {
  buildLoadBands,
  describeLoad,
  describeSexes,
  groupBySex,
  LOAD_CHART_HEIGHT,
  type CareByRecord,
  type LoadBand,
} from '../care';
import type { NcdsRecord } from '../types';
import { LazyChart } from '@/features/report/lazy-chart';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import { getStageSteps } from '../units';

const LoadChart = lazy(() => import('./load-chart').then((m) => ({ default: m.LoadChart })));

/** The chart in figures, for screen readers. */
function LoadTable({ bands }: { bands: readonly LoadBand[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>อสม. ที่เริ่มงาน จำแนกตามจำนวนผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล</caption>
        <thead>
          <tr>
            <th scope="col">จำนวนผู้ที่อยู่ในความดูแล</th>
            <th scope="col">อสม. ทั้งหมด (คน)</th>
            <th scope="col">อสม. ที่เริ่มงาน (คน)</th>
            <th scope="col">ร้อยละ</th>
          </tr>
        </thead>
        <tbody>
          {bands.map((band) => (
            <tr key={band.label}>
              <th scope="row">{band.range.trim()}</th>
              <td>{formatCount(band.volunteers)}</td>
              <td>{formatCount(band.started)}</td>
              <td>{band.percent === null ? 'ไม่มี อสม.' : band.percent.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StartersSection({
  records,
  careOf,
  careNotice,
  isRunning,
}: {
  records: readonly NcdsRecord[];
  careOf: CareByRecord | null;
  careNotice: ReactNode;
  isRunning: boolean;
}) {
  const bands = useMemo(() => careOf && buildLoadBands(records, careOf), [records, careOf]);
  const { groups, unknown } = useMemo(() => groupBySex(records), [records]);
  return (
    <section aria-labelledby="ncds-starters-heading" tabIndex={-1} className="outline-none">
      <h2 id="ncds-starters-heading" className="text-xl font-semibold lg:text-2xl">
        {isRunning ? 'อสม. กลุ่มใดเริ่มงานช้ากว่ากลุ่มอื่น' : 'อสม. กลุ่มใดเริ่มงานน้อยกว่ากลุ่มอื่น'}
      </h2>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-2">
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <h3 className="text-[17px] font-semibold">จำแนกตามจำนวนผู้ที่อยู่ในความดูแล</h3>
          {bands ? (
            <>
              <p className="mt-1 text-[15px]">{describeLoad(bands, isRunning)}</p>
              <p aria-hidden="true" className="mb-1 mt-3 text-sm text-kram-soft">
                ร้อยละของ อสม. ที่เริ่มงาน
              </p>
              <LazyChart height={LOAD_CHART_HEIGHT}>
                <div aria-hidden="true">
                  <LoadChart bands={bands} />
                </div>
              </LazyChart>
              <p aria-hidden="true" className="mt-1 text-center text-sm text-kram-soft">
                จำนวนผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล (คน) และจำนวน อสม. ในแต่ละกลุ่ม
              </p>
              <LoadTable bands={bands} />
            </>
          ) : (
            careNotice
          )}
        </div>
        <div className="min-w-0 border-t border-kram-rule px-3 py-4 sm:px-5 lg:border-l lg:border-t-0">
          <h3 className="text-[17px] font-semibold">จำแนกตามเพศ</h3>
          <p className="mb-3 mt-1 text-[15px]">{describeSexes(groups, isRunning)}</p>
          {groups.length > 0 && (
            <>
              <StageLegend steps={getStageSteps(isRunning)} />
              <StageBars
                groups={groups.map((g) => ({ ...g, name: `${g.name} ${formatCount(g.total)} คน` }))}
                groupHeading="เพศ"
                mode="percent"
                rowHeight={48}
                steps={getStageSteps(isRunning)}
              />
            </>
          )}
          {groups.length > 0 && unknown > 0 && (
            <p className="mt-1 text-sm text-kram-soft">
              ไม่รวม อสม. {formatCount(unknown)} คนที่ระบุเพศจากคำนำหน้าชื่อไม่ได้
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
