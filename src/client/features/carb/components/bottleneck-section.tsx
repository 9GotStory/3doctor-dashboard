import type { ReactNode } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { describeBottleneck, describeCoverage, summarizeReach } from '../follow-up';
import { countStarted, type CarbTotal } from '../progress';
import { CARB_RAMP } from '../ramp';
import { SegmentedBar } from '@/features/report/segmented-bar';

const DONE = CARB_RAMP.complete;
const HALF = CARB_RAMP.selfOnly;
const REST = CARB_RAMP.notStarted;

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
        {keepWords(`อสม. ที่นับให้ประชาชนแล้ว ทำได้เท่าใดเมื่อเทียบกับที่ตนเองทำได้ตลอด${before}`)}
      </h3>
      {volunteers === 0 ? (
        <p className="py-2 text-[15px] text-kram-soft">
          {keepWords(`${yet}ไม่มี อสม. ที่มีจำนวนประชาชนที่นับคาร์บให้เทียบได้ทั้งสองปี`)}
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
            ? 'งานช้าเพราะ อสม. ยังไม่ได้เริ่มนับให้ประชาชน หรือเพราะเริ่มแล้วแต่นับได้น้อย'
            : `ผู้ที่${yet}ไม่ได้รับการนับคาร์บอยู่ในความดูแลของ อสม. กลุ่มใด`,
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
              { label: 'นับให้ประชาชนแล้ว', count: started, color: DONE },
              { label: `${yet}ไม่ได้นับให้ประชาชน`, count: total.volunteers - started, color: REST },
            ]}
          />
          {reach ? (
            <>
              <SegmentedBar
                title={`ผู้ที่อยู่ในความดูแล ${formatCount(reach.waiting + reach.started)} คน จำแนกตาม อสม. ผู้ดูแล`}
                segments={[
                  { label: 'อสม. ที่นับให้ประชาชนแล้ว ดูแล', count: reach.started, color: DONE },
                  { label: `อสม. ที่${yet}ไม่ได้นับให้ประชาชน ดูแล`, count: reach.waiting, color: REST },
                ]}
              />
              {reach.startedStated > 0 && (
                <SegmentedBar
                  title={`ผู้ที่อยู่ในความดูแลของ อสม. ที่นับให้ประชาชนแล้ว ${formatCount(reach.startedStated)} คน จำแนกตามการได้รับการนับคาร์บ`}
                  segments={[
                    { label: 'ได้รับแล้ว', count: reach.reached, color: DONE },
                    {
                      label: `${yet}ไม่ได้รับ`,
                      count: reach.startedStated - reach.reached,
                      color: REST,
                    },
                  ]}
                />
              )}
              <p className="text-sm text-kram-soft">
                {keepWords(
                  [
                    'ระบบไม่ได้ระบุว่านับคาร์บให้ใคร จึงถือว่าเป็นผู้ที่อยู่ในความดูแลของ อสม. คนนั้น',
                    describeCoverage(reach, total.volunteers, isRunning),
                    ...(total.unstated > 0
                      ? [
                          `ผลงานของ อสม. ${formatCount(total.unstated)} คนที่มีสถานะสำเร็จโดยไม่ได้ระบุจำนวนประชาชน ไม่นำมาคิดว่าผู้ที่อยู่ในความดูแลได้รับการนับคาร์บแล้วหรือไม่`,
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
