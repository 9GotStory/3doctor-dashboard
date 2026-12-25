import type { ReactNode } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { countStarted, describeBottleneck, summarizeReach } from '../follow-up';
import type { CarbTotal } from '../progress';
import { SegmentedBar } from './segmented-bar';

const DONE = '#1e2e5c';
const HALF = '#6c80c9';
const REST = '#a3b0e0';

/** อสม. who count for citizens again, against what each of them reached in the whole last year. */
function OwnPace({
  ownPace,
  isRunning,
}: {
  ownPace: NonNullable<CarbTotal['yearOnYear']>['ownPace'];
  isRunning: boolean;
}) {
  const { reached, half, under } = ownPace;
  const volunteers = reached + half + under;
  const yet = isRunning ? 'ยัง' : '';
  const before = isRunning ? 'ปีก่อน' : 'ปีก่อนหน้า';
  return (
    <>
      <h3 className="text-[17px] font-semibold">
        {keepWords(`อสม. ที่เริ่มแล้วนับได้เท่าใด เมื่อเทียบกับที่ตนเองทำได้ตลอด${before}`)}
      </h3>
      {volunteers === 0 ? (
        <p className="py-2 text-[15px] text-kram-soft">
          {yet}ไม่มี อสม. ที่นับคาร์บให้ประชาชนทั้งสองปี จึง{yet}เทียบไม่ได้
        </p>
      ) : (
        <div className="mt-3">
          <SegmentedBar
            title={`อสม. ${formatCount(volunteers)} คนที่นับคาร์บให้ประชาชนทั้งสองปี`}
            segments={[
              { label: `เท่ากับหรือมากกว่า${before}`, count: reached, color: DONE },
              { label: `ตั้งแต่ครึ่งหนึ่งของ${before} แต่${yet}ไม่เท่า`, count: half, color: HALF },
              { label: `ไม่ถึงครึ่งหนึ่งของ${before}`, count: under, color: REST },
            ]}
          >
            <p className="mt-2 text-sm text-kram-soft">
              {keepWords(
                `อสม. กลุ่มนี้นับคาร์บให้ประชาชนรวม ${formatCount(ownPace.citizensCounted)} คน เทียบกับ ${formatCount(ownPace.citizensCountedLastYear)} คนตลอด${before}`,
              )}
            </p>
          </SegmentedBar>
        </div>
      )}
    </>
  );
}

/** Whether the work waits for volunteers to start, or for those who started to count for more. */
export function BottleneckSection({
  total,
  year,
  careNotice,
}: {
  total: CarbTotal;
  year: FiscalYearProgress;
  /** Stands in for the people in care when the registry has none for this area. */
  careNotice: ReactNode;
}) {
  const reach = summarizeReach(total);
  const started = countStarted(total);
  const { isRunning } = year;
  const isBehind = isRunning && (started / total.volunteers) * 100 < year.elapsedPercent;
  const yet = isRunning ? 'ยัง' : '';
  const ownPace = total.lastYear ? total.yearOnYear?.ownPace : undefined;

  return (
    <section aria-labelledby="carb-bottleneck-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-bottleneck-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords(
          isBehind
            ? 'งานช้าเพราะ อสม. ยังไม่ได้เริ่ม หรือเพราะเริ่มแล้วแต่นับได้น้อย'
            : `ผู้ที่${yet}ไม่ได้รับการนับคาร์บอยู่กับ อสม. กลุ่มใด`,
        )}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeBottleneck(total, reach, isRunning))}</p>

      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${ownPace ? 'lg:grid lg:grid-cols-2' : ''}`}
      >
        <div className="min-w-0 space-y-5 px-3 py-4 sm:px-5">
          <SegmentedBar
            title={`อสม. ${formatCount(total.volunteers)} คน จำแนกตามการนับคาร์บให้ประชาชน`}
            segments={[
              { label: 'เริ่มแล้ว', count: started, color: DONE },
              { label: `${yet}ไม่ได้เริ่ม`, count: total.volunteers - started, color: REST },
            ]}
          />
          {reach ? (
            <>
              <SegmentedBar
                title={`ผู้ที่อยู่ในความดูแล ${formatCount(reach.waiting + reach.started)} คน จำแนกตาม อสม. ผู้ดูแล`}
                segments={[
                  { label: 'อยู่กับ อสม. ที่เริ่มแล้ว', count: reach.started, color: DONE },
                  { label: `อยู่กับ อสม. ที่${yet}ไม่ได้เริ่ม`, count: reach.waiting, color: REST },
                ]}
              />
              {reach.reached !== null && reach.started > 0 && (
                <SegmentedBar
                  title={`ผู้ที่อยู่กับ อสม. ที่เริ่มแล้ว ${formatCount(reach.started)} คน จำแนกตามการได้รับการนับคาร์บ`}
                  segments={[
                    { label: 'ได้รับแล้ว', count: reach.reached, color: DONE },
                    { label: `${yet}ไม่ได้รับ`, count: reach.started - reach.reached, color: REST },
                  ]}
                />
              )}
              <p className="text-sm text-kram-soft">
                {keepWords(
                  [
                    'ระบบไม่ได้ระบุว่านับคาร์บให้ใคร จึงถือว่าเป็นผู้ที่อยู่ในความดูแลของ อสม. คนนั้น',
                    ...(reach.matched < total.volunteers
                      ? [
                          `ตัวเลขผู้ที่อยู่ในความดูแลมาจาก อสม. ${formatCount(reach.matched)} คน จาก ${formatCount(total.volunteers)} คนที่จับคู่กับทะเบียน 3 หมอได้`,
                        ]
                      : []),
                    ...(total.unstated > 0
                      ? [
                          `อสม. ${formatCount(total.unstated)} คนมีสถานะสำเร็จโดยไม่ได้ระบุจำนวนประชาชน จำนวนผู้ที่ได้รับแล้วจึงอาจต่ำกว่าที่ทำได้จริง`,
                        ]
                      : []),
                  ].join(' '),
                )}
              </p>
            </>
          ) : (
            careNotice
          )}
        </div>
        {ownPace && (
          <div className="min-w-0 border-t border-kram-rule px-3 py-4 sm:px-5 lg:border-l lg:border-t-0">
            <OwnPace ownPace={ownPace} isRunning={isRunning} />
          </div>
        )}
      </div>
    </section>
  );
}
