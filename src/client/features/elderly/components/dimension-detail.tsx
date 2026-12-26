import { lazy, useMemo } from 'react';
import type { ElderlyResultsResponse } from '@/types/api';
import { describeShare, formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from '@/features/report/lazy-chart';
import { SegmentedBar } from '@/features/report/segmented-bar';
import { MIN_GROUP } from '../group-coverage';
import { explainRegistry } from '../priority';
import {
  buildAgeRisks,
  countKnown,
  describeAges,
  describeDimension,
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
              <td>{age.percent === null ? 'น้อยเกินกว่าจะเทียบ' : describeShare(age.percent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function JointRisks({ risks }: { risks: readonly JointRisk[] }) {
  if (risks.length === 0) {
    return <p className="mt-1 text-[15px]">{keepWords('ไม่พบความเสี่ยงด้านอื่นในผู้ที่พบความเสี่ยงด้านนี้')}</p>;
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
                <span className="text-kram-soft"> {keepWords(`(${describeShare(percent)})`)}</span>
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
  changes,
  budgetYear,
}: {
  changes: ResultsTotal['details'][number]['sinceLastYear'];
  budgetYear: string;
}) {
  if (!changes) {
    return <p className="mt-1 text-[15px] text-kram-soft">ไม่มีข้อมูลของปีก่อน จึงแสดงส่วนนี้ไม่ได้</p>;
  }
  const { still, resolved, new: found } = changes;
  const before = still + resolved;
  const lastYear = Number(budgetYear) - 1;
  const news = `ผู้ที่มีผลปกติในด้านนี้เมื่อปีงบประมาณ ${lastYear} แล้วพบความเสี่ยงในปีงบประมาณ ${budgetYear}`;
  const change = found > 0 ? `${news} มี ${formatCount(found)} คน` : `ไม่มี${news}`;
  if (before === 0) {
    return (
      <p className="mt-1 text-[15px]">
        {keepWords(`ไม่มีผู้ที่พบความเสี่ยงด้านนี้เมื่อปีงบประมาณ ${lastYear} ในกลุ่มผู้ที่ทราบผลทั้งสองปี ${change}`)}
      </p>
    );
  }
  const who = `ผู้ที่พบความเสี่ยงด้านนี้ในปีงบประมาณ ${lastYear} และทราบผลแล้วในปีงบประมาณ ${budgetYear}`;
  if (before < MIN_GROUP) {
    return (
      <p className="mt-1 text-[15px]">
        {keepWords(
          `${who} มี ${formatCount(before)} คน แบ่งเป็นผู้ที่ยังพบความเสี่ยง ${formatCount(still)} คน และผู้ที่มีผลปกติแล้ว ${formatCount(resolved)} คน ${change}`,
        )}
      </p>
    );
  }
  return (
    <div className="mt-1">
      <SegmentedBar
        title={`${who} รวม ${formatCount(before)} คน`}
        segments={[
          { label: 'ยังพบความเสี่ยง', count: still, color: SCREENED_COLOR },
          { label: 'ผลปกติแล้ว', count: resolved, color: NORMAL_COLOR },
        ]}
      />
      <p className="mt-2 text-[15px]">{keepWords(change)}</p>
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
  budgetYear,
  onOpenList,
}: {
  row: DimensionRow;
  total: ResultsTotal;
  registryStatus: ElderlyResultsResponse['registryStatus'];
  budgetYear: string;
  onOpenList: () => void;
}) {
  const ages = useMemo(() => buildAgeRisks(total, index), [total, index]);
  const joint = useMemo(() => getJointRisks(total, index), [total, index]);
  const detail = total.details[index];
  const sex = detail?.sex;
  const withoutSex = sex
    ? countKnown(total.dimensions[index] ?? { risk: 0, normal: 0 }) -
      countKnown(sex.female) -
      countKnown(sex.male)
    : 0;
  const isSexCompared =
    sex !== undefined &&
    sex !== null &&
    [sex.female, sex.male].every((counts) => countKnown(counts) >= MIN_GROUP);
  const isComparable = ages.some((age) => age.percent !== null);
  return (
    <>
      <h3 className="text-lg font-semibold">
        ด้านที่ {index + 1} {name}
      </h3>
      <p className="mt-1">{keepWords(describeDimension(total, index))}</p>
      {risk > 0 && !sex && (
        <p className="mt-1 text-sm text-kram-soft">
          {keepWords(`${explainRegistry(registryStatus)} จึงยังเทียบเพศหญิงกับเพศชายไม่ได้`)}
        </p>
      )}
      {risk > 0 && sex && !isSexCompared && (
        <p className="mt-1 text-sm text-kram-soft">
          {keepWords(`ไม่เทียบเพศหญิงกับเพศชาย เพราะเพศใดเพศหนึ่งมีผู้ที่ทราบผลไม่ถึง ${MIN_GROUP} คน`)}
        </p>
      )}
      {risk > 0 && isSexCompared && withoutSex > 0 && (
        <p className="mt-1 text-sm text-kram-soft">
          {keepWords(`การเทียบเพศหญิงกับเพศชายไม่รวมผู้ที่ยังไม่ทราบเพศ ${formatCount(withoutSex)} คน`)}
        </p>
      )}
      {risk > 0 && (
        <>
          <Heading>พบในแต่ละช่วงอายุมากเพียงใด</Heading>
          <p className="mt-1 text-[15px]">{keepWords(describeAges(ages))}</p>
          {isComparable && (
            <LazyChart height={CHART_HEIGHT}>
              <div aria-hidden="true">
                <AgeRiskChart
                  ages={ages}
                  scale={getShareScale(ages.map((age) => age.percent))}
                  height={CHART_HEIGHT}
                />
              </div>
            </LazyChart>
          )}
          <AgeTable ages={ages} name={name} />
          <Heading>ผู้ที่พบความเสี่ยงด้านนี้พบความเสี่ยงด้านใดร่วมด้วย</Heading>
          <JointRisks risks={joint} />
          {risk < MIN_GROUP && joint.length > 0 && (
            <p className="mt-2 text-sm text-kram-soft">
              {keepWords(`ไม่แสดงร้อยละ เพราะผู้ที่พบความเสี่ยงด้านนี้มีไม่ถึง ${MIN_GROUP} คน`)}
            </p>
          )}
        </>
      )}
      <Heading>ผลของคนเดียวกันเปลี่ยนไปจากปีก่อนอย่างไร</Heading>
      <SinceLastYear changes={detail?.sinceLastYear ?? null} budgetYear={budgetYear} />
      {risk > 0 && (
        <div className="mt-5">
          <ListButton people={risk} who="ผู้ที่พบความเสี่ยงด้านนี้" onClick={onOpenList} />
        </div>
      )}
    </>
  );
}
