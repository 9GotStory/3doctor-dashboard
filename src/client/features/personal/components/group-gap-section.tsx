import { lazy } from 'react';
import { AGED60_WITHOUT_GROUP_FILTER } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from '@/features/report/lazy-chart';
import { ListButton } from '@/features/report/list-button';
import { SegmentedBar } from '@/features/report/segmented-bar';
import type { PersonalPopulationResponse } from '@/types/api';
import { countGroups, describeGroupGap, describeUnder60, getGroupBands } from '../population';
import { COUNTED, SMALLEST_SHARE_BASE, type ListFilters } from '../vulnerable';
import { ChartKey } from './chart-key';
import { DEPENDENCY_COLORS, GROUPED, UNGROUPED } from './chart-colors';

const GroupGapChart = lazy(() =>
  import('./group-gap-chart').then((m) => ({ default: m.GroupGapChart })),
);

const CHART_HEIGHT = 280;

/** The chart in figures, for screen readers. */
function YearTable({ years }: { years: PersonalPopulationResponse['dependencyByAge'] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>ผู้ที่มีอายุ 60 ถึง 74 ปีในทะเบียน จำแนกตามอายุและการจัดกลุ่ม</caption>
        <thead>
          <tr>
            <th scope="col">อายุ (ปี)</th>
            <th scope="col">{GROUPED.name} (คน)</th>
            <th scope="col">{UNGROUPED.name} (คน)</th>
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year.age}>
              <th scope="row">{year.age}</th>
              <td>{formatCount(year.withGroup)}</td>
              <td>{formatCount(year.withoutGroup)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Which older people have no dependency group yet, and which group the others have. */
export function GroupGapSection({
  data,
  onOpenList,
}: {
  data: PersonalPopulationResponse;
  onOpenList: (filters: ListFilters) => void;
}) {
  const { aged60, withoutGroup } = countGroups(data);
  const under60 = describeUnder60(data.under60WithGroup);
  return (
    <section aria-labelledby="group-gap-heading">
      <h2 id="group-gap-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ผู้สูงอายุกลุ่มใดยังไม่ได้จัดกลุ่ม')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeGroupGap(data))}</p>
      {aged60 === 0 && under60 && <p className="mt-1 max-w-[90ch]">{keepWords(under60)}</p>}
      {aged60 > 0 && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-2">
          <div className="min-w-0 px-3.5 py-4 sm:px-5">
            <h3 className="mb-2 text-[17px] font-semibold">
              ผู้ที่มีอายุ 60 ถึง 74 ปีในทะเบียน จำแนกตามอายุรายปี
            </h3>
            <ChartKey items={[GROUPED, UNGROUPED]}>แกนตั้งคือจำนวนคน</ChartKey>
            <div className="mt-3">
              <LazyChart height={CHART_HEIGHT}>
                <div aria-hidden="true">
                  <GroupGapChart years={data.dependencyByAge} height={CHART_HEIGHT} />
                </div>
              </LazyChart>
              <YearTable years={data.dependencyByAge} />
            </div>
            {withoutGroup > 0 && (
              <div className="mt-4">
                <ListButton
                  people={withoutGroup}
                  who="ผู้สูงอายุที่ยังไม่ได้จัดกลุ่ม"
                  onClick={() =>
                    onOpenList({ ...COUNTED, elderlyGroup: AGED60_WITHOUT_GROUP_FILTER })
                  }
                />
              </div>
            )}
          </div>
          <div className="min-w-0 border-t border-kram-rule px-3.5 py-4 sm:px-5 lg:border-l lg:border-t-0">
            <h3 className="mb-3 text-[17px] font-semibold">
              {keepWords('ผู้สูงอายุในทะเบียนที่จัดกลุ่มแล้ว จำแนกตามช่วงอายุ')}
            </h3>
            <div className="space-y-5">
              {getGroupBands(data).map(({ name, social, homebound, bedridden, people }) =>
                people < SMALLEST_SHARE_BASE ? (
                  <p key={name} className="text-[15px]">
                    <span className="font-semibold">{name}</span>{' '}
                    {keepWords(
                      people === 0 ? 'ไม่มีผู้ที่จัดกลุ่มแล้ว' : `จัดกลุ่มแล้วเพียง ${formatCount(people)} คน`,
                    )}
                  </p>
                ) : (
                  <SegmentedBar
                    key={name}
                    title={name}
                    segments={[
                      { label: 'ติดสังคม', count: social, color: DEPENDENCY_COLORS.social },
                      { label: 'ติดบ้าน', count: homebound, color: DEPENDENCY_COLORS.homebound },
                      { label: 'ติดเตียง', count: bedridden, color: DEPENDENCY_COLORS.bedridden },
                    ]}
                  />
                ),
              )}
            </div>
            {under60 && <p className="mt-5 text-sm text-kram-soft">{keepWords(under60)}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
