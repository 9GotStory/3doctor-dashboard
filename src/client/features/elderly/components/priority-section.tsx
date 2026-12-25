import { useMemo } from 'react';
import type { ElderlySummaryResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import type { StageGroup } from '@/features/report/stage-groups';
import type { ElderlyTrait } from '@/lib/dashboard-view';
import { countUnknownResults } from '../group-coverage';
import {
  buildLastYearGroups,
  buildPriorityGroups,
  describePriority,
  getOutcomeSteps,
  hasLastYearResults,
  type PriorityGroup,
} from '../priority';
import { getGroupName, type ElderlyTotal } from '../progress';
import { WAITING_COLOR } from '../units';

const ROW_HEIGHT = 64;

function GroupName({ group }: { group: StageGroup }) {
  return (
    <span className="flex h-full flex-col justify-center px-1.5 text-sm leading-tight sm:text-[15px]">
      {keepWords(group.name)}
      <span className="text-sm text-kram-soft">{formatCount(group.total)} คน</span>
    </span>
  );
}

function PriorityRow({
  group: { trait, name, people, reason },
  waiting,
  onOpen,
}: {
  group: PriorityGroup;
  waiting: number;
  onOpen: (trait: ElderlyTrait) => void;
}) {
  const share = people === null || waiting === 0 ? 0 : (people / waiting) * 100;
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h4 className="text-[15px] font-semibold">{keepWords(name)}</h4>
        {people !== null && people > 0 ? (
          <button
            type="button"
            onClick={() => onOpen(trait)}
            className="min-h-10 shrink-0 rounded-lg border border-kram-control bg-white px-4 text-[15px] hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
          >
            <span className="sr-only">{name}</span> ดูรายชื่อ{' '}
            <span className="font-semibold">{formatCount(people)} คน</span>
          </button>
        ) : (
          people === 0 && <p className="text-[15px] text-kram-soft">ไม่มีผู้ใดในกลุ่มนี้</p>
        )}
      </div>
      {people !== null && people > 0 && (
        <span aria-hidden="true" className="my-2 block h-2 rounded-full bg-kram-track">
          <span
            className="block h-full rounded-full"
            style={{ width: `${share}%`, minWidth: 4, backgroundColor: WAITING_COLOR }}
          />
        </span>
      )}
      {people !== 0 && <p className="text-sm text-kram-soft">{keepWords(reason)}</p>}
    </li>
  );
}

/** Last year's result against this year's status, and the people to screen first. */
export function PrioritySection({
  total,
  registryStatus,
  isRunning,
  budgetYear,
  onOpenList,
}: {
  total: ElderlyTotal;
  registryStatus: ElderlySummaryResponse['registryStatus'];
  isRunning: boolean;
  budgetYear: string;
  onOpenList: (trait: ElderlyTrait) => void;
}) {
  const { yearOnYear, waiting } = total;
  const groups = useMemo(
    () => (yearOnYear && hasLastYearResults(yearOnYear) ? buildLastYearGroups(yearOnYear) : []),
    [yearOnYear],
  );
  const steps = useMemo(() => getOutcomeSteps(isRunning), [isRunning]);
  const lastYear = Number(budgetYear) - 1;
  const unknown = countUnknownResults(total);
  const hasChart = groups.length > 0;
  if (!hasChart && waiting === 0) return null;
  return (
    <section aria-labelledby="elderly-priority-heading">
      <h2 id="elderly-priority-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords(isRunning ? 'ควรคัดกรองผู้ใดก่อน' : 'ผู้ที่ไม่ได้รับการคัดกรองอยู่ในกลุ่มใด')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describePriority(total, isRunning))}</p>
      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${hasChart && waiting > 0 ? 'lg:grid lg:grid-cols-2' : ''}`}
      >
        {hasChart && (
          <div className="min-w-0 px-3 py-4 sm:px-5">
            <h3 className="text-[17px] font-semibold">
              {keepWords(
                `ผู้สูงอายุแต่ละกลุ่มตามผลของปีงบประมาณ ${lastYear} อยู่ในสถานะใดในปีงบประมาณ ${budgetYear}`,
              )}
            </h3>
            <div className="mt-3">
              <StageLegend steps={steps} />
              <StageBars
                groups={groups}
                people="ผู้สูงอายุ"
                caption={`สถานะในปีงบประมาณ ${budgetYear} ของผู้สูงอายุ`}
                groupHeading={`ผลของปีงบประมาณ ${lastYear}`}
                steps={steps}
                mode="percent"
                rowHeight={ROW_HEIGHT}
                renderName={(group) => <GroupName group={group} />}
              />
            </div>
            <p className="mt-3 text-sm text-kram-soft">
              {keepWords(
                `เทียบจากชื่อ ปีเกิด และตำบลของผู้สูงอายุระหว่างสองปีงบประมาณ ผู้ที่เปลี่ยนชื่อหรือย้ายตำบลจึงนับเป็นผู้ที่ไม่มีผลของปีก่อน${unknown > 0 ? ` และไม่รวมผู้ที่คัดกรองแล้วแต่ยังไม่ทราบผล ${formatCount(unknown)} คน` : ''}`,
              )}
            </p>
          </div>
        )}
        {waiting > 0 && (
          <div
            className={`min-w-0 px-3 py-4 sm:px-5 ${hasChart ? 'border-t border-kram-rule lg:border-l lg:border-t-0' : ''}`}
          >
            <h3 className="text-[17px] font-semibold">
              {keepWords(isRunning ? 'กลุ่มที่ควรได้รับการคัดกรองก่อน' : 'กลุ่มที่ควรได้รับการคัดกรองก่อนแต่ไม่ได้รับ')}
            </h3>
            <p className="mb-4 mt-1 text-sm text-kram-soft">
              {keepWords(
                `แถบเทียบกับผู้ที่${getGroupName('waiting', isRunning)}ทั้งหมด ${formatCount(waiting)} คน ผู้สูงอายุหนึ่งคนอาจอยู่ได้หลายกลุ่ม เมื่อไม่นับซ้ำมี ${formatCount(total.priority.inAnyGroup)} คน`,
              )}
            </p>
            <ul className="divide-y divide-kram-rule">
              {buildPriorityGroups(total, registryStatus, isRunning).map((group) => (
                <PriorityRow
                  key={group.trait}
                  group={group}
                  waiting={waiting}
                  onOpen={onOpenList}
                />
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
