import { lazy, useMemo } from 'react';
import type { ElderlyResultsResponse } from '@/types/api';
import { formatCount, formatShare, keepWords } from '@/features/overview/format';
import { CareNotice } from '@/features/report/care-notice';
import { LazyChart } from '@/features/report/lazy-chart';
import { SegmentedBar } from '@/features/report/segmented-bar';
import { MIN_GROUP } from '../group-coverage';
import {
  buildAgeRisks,
  describeRisk,
  describeSexes,
  getJointRisks,
  getShareScale,
  type AgeRisk,
  type DimensionRow,
  type JointRisk,
  type ResultsTotal,
} from '../results';
import { NORMAL_COLOR, SCREENED_COLOR } from '../units';
import { ListButton } from '@/features/report/list-button';

const AgeRiskChart = lazy(() =>
  import('./age-risk-chart').then((m) => ({ default: m.AgeRiskChart })),
);

const CHART_HEIGHT = 220;

/** The chart in figures, for screen readers. */
function AgeTable({ ages, name }: { ages: readonly AgeRisk[]; name: string }) {
  return (
    <div className="sr-only">
      <table>
        <caption>ผู้ที่พบความเสี่ยงด้าน{name} จำแนกตามช่วงอายุ</caption>
        <thead>
          <tr>
            <th scope="col">ช่วงอายุ</th>
            <th scope="col">พบความเสี่ยง (คน)</th>
            <th scope="col">ทราบผลแล้ว (คน)</th>
            <th scope="col">สัดส่วน</th>
          </tr>
        </thead>
        <tbody>
          {ages.map((age) => (
            <tr key={age.name}>
              <th scope="row">{age.longName}</th>
              <td>{formatCount(age.risk)}</td>
              <td>{formatCount(age.people)}</td>
              <td>{age.percent === null ? 'น้อยเกินกว่าจะเทียบ' : formatShare(age.percent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function JointRisks({ risks }: { risks: readonly JointRisk[] }) {
  if (risks.length === 0) {
    return <p className="mt-1 text-[15px]">{keepWords('ไม่พบความเสี่ยงด้านอื่นร่วมด้วย')}</p>;
  }
  return (
    <ul className="mt-2 space-y-2.5">
      {risks.map(({ name, people, percent }) => (
        <li key={name} className="text-[15px]">
          <span className="flex flex-wrap items-baseline justify-between gap-x-4">
            {name}{' '}
            <span>
              <span className="font-semibold">{formatCount(people)} คน</span>
              {percent !== null && (
                <span className="text-kram-soft"> {keepWords(`(${formatShare(percent)})`)}</span>
              )}
            </span>
          </span>
          {percent !== null && (
            <span aria-hidden="true" className="mt-1 block h-2 rounded-full bg-kram-track">
              <span
                className="block h-full rounded-full"
                style={{ width: `${percent}%`, minWidth: 4, backgroundColor: SCREENED_COLOR }}
              />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** What became of last year's risk in the people who were screened in both years. */
function SinceLastYear({
  changes: { still, resolved, new: found },
}: {
  changes: NonNullable<ResultsTotal['details'][number]['sinceLastYear']>;
}) {
  const before = still + resolved;
  const who = `ผู้ที่ปีก่อนพบความเสี่ยง ${formatCount(before)} คน`;
  const change =
    found > 0 ? `เพิ่งพบความเสี่ยง ${formatCount(found)} คน จากผู้ที่ปีก่อนมีผลปกติ` : 'ไม่มีผู้ที่เพิ่งพบความเสี่ยง';
  return (
    <div className="mt-1 space-y-2 text-[15px]">
      {before >= MIN_GROUP ? (
        <SegmentedBar
          title={who}
          segments={[
            { label: 'ยังพบความเสี่ยง', count: still, color: SCREENED_COLOR },
            { label: 'ผลปกติแล้ว', count: resolved, color: NORMAL_COLOR },
          ]}
        />
      ) : (
        <p>
          {keepWords(
            before === 0
              ? 'ไม่มีผู้ที่ปีก่อนพบความเสี่ยง'
              : `${who} ยังพบความเสี่ยง ${formatCount(still)} คน และผลปกติแล้ว ${formatCount(resolved)} คน`,
          )}
        </p>
      )}
      <p>{keepWords(change)}</p>
    </div>
  );
}

const Heading = ({ children }: { children: string }) => (
  <h4 className="mt-6 text-[15px] font-semibold">{keepWords(children)}</h4>
);

/** Who is at risk in one dimension, and with what else. */
export function DimensionDetail({
  row: { index, name, risk },
  total,
  registryStatus,
  onOpenList,
  onRetry,
  isRetrying,
}: {
  row: DimensionRow;
  total: ResultsTotal;
  registryStatus: ElderlyResultsResponse['registryStatus'];
  onOpenList: () => void;
  /** Loads the results again, for a registry that could not be read. */
  onRetry: () => unknown;
  isRetrying: boolean;
}) {
  const ages = useMemo(() => buildAgeRisks(total, index), [total, index]);
  const joint = useMemo(() => getJointRisks(total, index), [total, index]);
  const detail = total.details[index];
  const changes = detail?.sinceLastYear;
  const sexes = describeSexes(total, index);
  const isComparable = ages.some((age) => age.percent !== null);
  return (
    <>
      <h3 className="text-lg font-semibold">
        ด้านที่ {index + 1} {name}
      </h3>
      <p className="mt-1">
        {keepWords(describeRisk(total.dimensions[index] ?? { risk: 0, normal: 0 }))}
      </p>
      {risk > 0 && sexes && <p>{keepWords(sexes)}</p>}
      {risk > 0 && registryStatus === 'failed' && (
        <CareNotice problem="failed" onRetry={onRetry} isRetrying={isRetrying} />
      )}
      {risk > 0 && (
        <>
          {isComparable ? (
            <>
              <Heading>สัดส่วนตามช่วงอายุ</Heading>
              <LazyChart height={CHART_HEIGHT}>
                <div aria-hidden="true">
                  <AgeRiskChart
                    ages={ages}
                    scale={getShareScale(ages.map((age) => age.percent))}
                    height={CHART_HEIGHT}
                  />
                </div>
              </LazyChart>
            </>
          ) : (
            <p className="mt-1 text-[15px]">
              {keepWords(`ไม่แสดงสัดส่วนตามช่วงอายุ เพราะแต่ละช่วงมีผู้ที่ทราบผลไม่ถึง ${MIN_GROUP} คน`)}
            </p>
          )}
          <AgeTable ages={ages} name={name} />
          <Heading>ความเสี่ยงที่พบร่วมด้วย</Heading>
          <JointRisks risks={joint} />
        </>
      )}
      {changes && (
        <>
          <Heading>เทียบกับผลของปีก่อน</Heading>
          <SinceLastYear changes={changes} />
        </>
      )}
      {risk > 0 && (
        <div className="mt-5">
          <ListButton people={risk} who="ผู้ที่พบความเสี่ยงด้านนี้" onClick={onOpenList} />
        </div>
      )}
    </>
  );
}
