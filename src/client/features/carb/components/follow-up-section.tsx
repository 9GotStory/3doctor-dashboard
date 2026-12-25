import type { ReactNode } from 'react';
import { CARB_STAGES } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import {
  buildFollowUpGroups,
  describeCoverage,
  describeDiabetes,
  describeFollowUp,
  summarizeReach,
  type FollowUpGroup,
} from '../follow-up';
import { getStageText, type CarbTotal } from '../progress';
import { CARB_RAMP } from '../ramp';
import { SegmentedBar } from '@/features/report/segmented-bar';

function Group({ group, volunteers }: { group: FollowUpGroup; volunteers: number }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-[15px] font-semibold">{keepWords(group.name)}</p>
        <p className="shrink-0 text-right text-[17px] font-semibold">
          {keepWords(`${formatCount(group.count)} คน`)}
          <span className="block text-sm font-normal text-kram-soft">
            {keepWords(`ร้อยละ ${((group.count / volunteers) * 100).toFixed(1)}`)}
          </span>
        </p>
      </div>
      <span aria-hidden="true" className="my-1.5 block h-2 rounded-full bg-kram-track">
        <span
          className="block h-full rounded-full bg-kram-fill"
          style={{
            width: `${(group.count / volunteers) * 100}%`,
            minWidth: group.count > 0 ? 4 : undefined,
          }}
        />
      </span>
      {group.note && <p className="text-sm text-kram-soft">{keepWords(group.note)}</p>}
    </li>
  );
}

/** The groups that do not count for citizens yet, and where people with diabetes are. */
export function FollowUpSection({
  total,
  isRunning,
  careNotice,
}: {
  total: CarbTotal;
  isRunning: boolean;
  /** Stands in for the people in care when the registry has none for this area. */
  careNotice: ReactNode;
}) {
  const groups = buildFollowUpGroups(total, isRunning);
  const isEveryoneCounting = groups.every((g) => g.count === 0);
  const reach = summarizeReach(total);
  const care = reach && total.care;
  const countStages = (field: 'people' | 'diabetes') =>
    CARB_STAGES.map((stage) => ({
      label: `อสม. ที่${getStageText(stage, isRunning).short} ดูแล`,
      count: care?.stages[stage][field] ?? 0,
      color: CARB_RAMP[stage],
    }));
  const diabetes = countStages('diabetes');
  const people = countStages('people');
  const sum = (parts: typeof people) => formatCount(parts.reduce((n, part) => n + part.count, 0));

  return (
    <section aria-labelledby="carb-groups-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-groups-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords(
          isEveryoneCounting
            ? 'อสม. นับคาร์บให้ประชาชนครบทุกคนหรือไม่'
            : isRunning
              ? 'ควรเริ่มติดตาม อสม. กลุ่มใดก่อน'
              : 'อสม. ที่ไม่ได้นับคาร์บให้ประชาชนอยู่ในกลุ่มใด',
        )}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeFollowUp(total, isRunning))}</p>

      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${isEveryoneCounting ? '' : 'lg:grid lg:grid-cols-2'}`}
      >
        {!isEveryoneCounting && (
          <div className="min-w-0 border-b border-kram-rule px-3 py-4 sm:px-5 lg:border-b-0 lg:border-r">
            <h3 className="text-[17px] font-semibold">
              {isRunning ? 'เรียงจากกลุ่มที่พร้อมนับให้ประชาชนมากที่สุด' : 'จำนวน อสม. ในแต่ละกลุ่ม'}
            </h3>
            <p className="mt-1 text-sm text-kram-soft">
              {keepWords(`ร้อยละคิดจาก อสม. ทั้งหมด ${formatCount(total.volunteers)} คน`)}
            </p>
            <ul className="mt-3 divide-y divide-kram-rule">
              {groups.map((group) => (
                <Group key={group.key} group={group} volunteers={total.volunteers} />
              ))}
            </ul>
          </div>
        )}
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <h3 className="text-[17px] font-semibold">ผู้ป่วยเบาหวานอยู่ในความดูแลของ อสม. ขั้นใด</h3>
          {care ? (
            <>
              <p className="mt-1 text-[15px]">{keepWords(describeDiabetes(care, isRunning))}</p>
              {diabetes.some((d) => d.count > 0) && (
                <div className="mt-4 space-y-5">
                  <SegmentedBar title={`ผู้ป่วยเบาหวาน ${sum(diabetes)} คน`} segments={diabetes} />
                  <SegmentedBar title={`ผู้ที่อยู่ในความดูแลทั้งหมด ${sum(people)} คน`} segments={people} />
                </div>
              )}
              <p className="mt-4 text-sm text-kram-soft">
                {keepWords(
                  `จำนวนผู้ป่วยมาจากโรคที่บันทึกไว้ในทะเบียน และแสดงเป็นยอดรวมเท่านั้น ข้อมูลไม่ได้บอกว่าผู้ป่วยคนใดได้รับการนับคาร์บแล้ว ${describeCoverage(reach, total.volunteers, isRunning)}`,
                )}
              </p>
            </>
          ) : (
            careNotice
          )}
        </div>
      </div>
    </section>
  );
}
