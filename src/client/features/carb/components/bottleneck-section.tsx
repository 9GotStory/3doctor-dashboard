import { formatCount } from '@/features/overview/format';
import { SegmentedBar } from '@/features/report/segmented-bar';
import { countStarted, type CarbTotal } from '../progress';
import { CARB_RAMP } from '../ramp';
import { summarizeReach } from '../reach';

const DONE = CARB_RAMP.complete;
const HALF = CARB_RAMP.selfOnly;
const REST = CARB_RAMP.notStarted;

/** Whether the work waits for volunteers to start, or for those who started to count for more. */
export function BottleneckSection({ total, isRunning }: { total: CarbTotal; isRunning: boolean }) {
  const reach = summarizeReach(total);
  const started = countStarted(total);
  const ownPace = total.lastYear ? total.yearOnYear?.ownPace : undefined;
  const compared = ownPace ? ownPace.reached + ownPace.half + ownPace.under : 0;
  const not = isRunning ? 'ยังไม่' : 'ไม่ได้';

  return (
    <section aria-labelledby="carb-bottleneck-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-bottleneck-heading" className="text-xl font-semibold lg:text-2xl">
        การนับคาร์บให้ประชาชน
      </h2>

      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${compared > 0 ? 'lg:grid lg:grid-cols-2' : ''}`}
      >
        <div className="min-w-0 space-y-5 px-3 py-4 sm:px-5">
          <SegmentedBar
            title={`อสม. ${formatCount(total.volunteers)} คน`}
            segments={[
              { label: 'นับแล้ว', count: started, color: DONE },
              { label: `${not}นับ`, count: total.volunteers - started, color: REST },
            ]}
          />
          {reach && (
            <SegmentedBar
              title={`ประชาชน ${formatCount(reach.waiting + reach.started)} คนในความดูแลของ อสม.`}
              segments={[
                { label: 'อสม. ผู้ดูแลนับแล้ว', count: reach.started, color: DONE },
                { label: `อสม. ผู้ดูแล${not}นับ`, count: reach.waiting, color: REST },
              ]}
            />
          )}
          {reach && reach.startedStated > 0 && (
            <SegmentedBar
              title={`ประชาชน ${formatCount(reach.startedStated)} คนในความดูแลของ อสม. ที่เริ่มนับแล้ว`}
              segments={[
                { label: 'ได้รับการนับแล้ว', count: reach.reached, color: DONE },
                {
                  label: isRunning ? 'ยังไม่ได้รับการนับ' : 'ไม่ได้รับการนับ',
                  count: reach.startedStated - reach.reached,
                  color: REST,
                },
              ]}
            />
          )}
        </div>
        {ownPace && compared > 0 && (
          <div className="min-w-0 border-t border-kram-rule px-3 py-4 sm:px-5 lg:border-l lg:border-t-0">
            <SegmentedBar
              title={`อสม. ${formatCount(compared)} คนที่นับทั้งสองปี เทียบกับผลงานของตนเองใน${isRunning ? 'ปีก่อน' : 'ปีก่อนหน้า'}`}
              segments={[
                { label: 'เท่าเดิมหรือมากกว่า', count: ownPace.reached, color: DONE },
                { label: 'ครึ่งหนึ่งขึ้นไป', count: ownPace.half, color: HALF },
                { label: 'ไม่ถึงครึ่ง', count: ownPace.under, color: REST },
              ]}
            />
          </div>
        )}
      </div>
    </section>
  );
}
