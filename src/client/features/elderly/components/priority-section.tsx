import { useMemo } from 'react';
import type { ElderlySummaryResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import type { StageGroup } from '@/features/report/stage-groups';
import type { ElderlyTrait } from '@/lib/dashboard-view';
import {
  buildLastYearGroups,
  buildPriorityGroups,
  describeEstimate,
  getOutcomeSteps,
  hasLastYearResults,
  type PriorityGroup,
} from '../priority';
import { type ElderlyTotal } from '../progress';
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
  group: { trait, name, people, detail },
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
          people === 0 && <p className="text-[15px] text-kram-soft">0 คน</p>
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
      {people !== 0 && detail && <p className="text-sm text-kram-soft">{keepWords(detail)}</p>}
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
  const estimate = describeEstimate(total, isRunning);
  const hasChart = groups.length > 0;
  if (!hasChart && waiting === 0) return null;
  return (
    <section aria-labelledby="elderly-priority-heading">
      <h2 id="elderly-priority-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords(
          waiting === 0 ? 'ผลเทียบกับปีก่อน' : isRunning ? 'กลุ่มที่ควรคัดกรองก่อน' : 'กลุ่มที่ไม่ได้รับการคัดกรอง',
        )}
      </h2>
      {estimate && <p className="mt-1 max-w-[90ch]">{keepWords(estimate)}</p>}
      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${hasChart && waiting > 0 ? 'lg:grid lg:grid-cols-2' : ''}`}
      >
        {hasChart && (
          <div className="min-w-0 px-3 py-4 sm:px-5">
            <h3 className="text-[17px] font-semibold">
              {keepWords(`ผู้สูงอายุตามผลของปีงบประมาณ ${lastYear}`)}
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
          </div>
        )}
        {waiting > 0 && (
          <div
            className={`min-w-0 px-3 py-4 sm:px-5 ${hasChart ? 'border-t border-kram-rule lg:border-l lg:border-t-0' : ''}`}
          >
            <h3 className="mb-4 text-[17px] font-semibold">
              {keepWords(
                `ควรคัดกรองก่อน ${formatCount(total.priority.inAnyGroup)} จาก ${formatCount(waiting)} คน`,
              )}
            </h3>
            <ul className="divide-y divide-kram-rule">
              {buildPriorityGroups(total, registryStatus).map((group) => (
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
