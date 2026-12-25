import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ELDERLY_DIMENSIONS, type ElderlyGroup } from '@shared/index';
import type { ElderlyPeopleResponse } from '@/types/api';
import { formatCount, joinThaiList, keepWords } from '@/features/overview/format';
import { ReportError } from '@/features/report/report-states';
import type { ElderlyTrait } from '@/lib/dashboard-view';
import { formatUnitName } from '@/lib/unit';
import { explainRegistry, TRAIT_NAMES } from '../priority';
import { getGroupName } from '../progress';
import { elderlyPeopleQueryOptions } from '../queries';

const NO_TRAITS: readonly ElderlyTrait[] = [];

type Person = ElderlyPeopleResponse['records'][number];

function describeRisks({ results }: Person): string {
  const names = ELDERLY_DIMENSIONS.filter((_, i) => results?.[i] === 'risk');
  return names.length > 0 ? `พบความเสี่ยงด้าน${joinThaiList(names)}` : 'ผลปกติทุกด้าน';
}

const describePlace = ({ villageNo, villageName, tambon }: Person) =>
  villageNo === null
    ? `ต.${tambon} (ยังระบุหมู่บ้านไม่ได้)`
    : `หมู่ที่ ${villageNo} ${villageName} ต.${tambon}`;

const DEPENDENCY_NAMES = { social: 'ติดสังคม', homebound: 'ติดบ้าน', bedridden: 'ติดเตียง' };

/** Why someone may have to come first. */
function describeNeeds({ lastYearRisks, dependency }: Person, hasLastYear: boolean): string {
  const before =
    lastYearRisks === null
      ? hasLastYear
        ? 'ไม่มีผลของปีก่อน'
        : 'ยังไม่มีข้อมูลของปีก่อน'
      : lastYearRisks === 0
        ? 'ปีก่อนไม่พบความเสี่ยง'
        : `ปีก่อนพบความเสี่ยง ${lastYearRisks} ด้าน`;
  return `${before} ${dependency ? `กลุ่ม${DEPENDENCY_NAMES[dependency]}` : 'ไม่มีข้อมูลกลุ่ม'}`;
}

/** Nobody is found, or nobody can be, because the source of a filter is missing. */
function explainEmpty(
  only: readonly ElderlyTrait[],
  { hasLastYear, registryStatus }: ElderlyPeopleResponse,
): string {
  if (only.includes('riskLastYear') && !hasLastYear) {
    return 'ยังไม่มีข้อมูลของปีก่อน จึงยังแสดงรายชื่อนี้ไม่ได้';
  }
  if (only.includes('homebound') && registryStatus !== 'ok') {
    return `${explainRegistry(registryStatus)} จึงยังแสดงรายชื่อนี้ไม่ได้`;
  }
  return 'ไม่มีผู้สูงอายุในกลุ่มนี้ของพื้นที่ที่เลือก';
}

/** The people of one group. #107 gives it the other filters and the export. */
export function PeopleList({
  group,
  only = NO_TRAITS,
  isRunning,
  tambons,
  units,
  budgetYear,
}: {
  group: ElderlyGroup;
  only?: readonly ElderlyTrait[];
  isRunning: boolean;
  tambons: string[];
  units: string[];
  budgetYear: string;
}) {
  const [page, setPage] = useState(1);
  const { data, error, isPlaceholderData, refetch } = useQuery(
    elderlyPeopleQueryOptions({ group, only, tambons, units, budgetYear, page }),
  );

  if (!data) {
    return error ? (
      <ReportError message={error.message} onRetry={refetch} />
    ) : (
      <p role="status" className="py-8 text-center text-kram-soft">
        กำลังโหลดรายชื่อ…
      </p>
    );
  }
  const pager =
    'min-h-10 rounded-lg border border-kram-control bg-white px-4 text-[15px] enabled:hover:border-kram-fill disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';
  return (
    <div aria-busy={isPlaceholderData}>
      <p aria-live="polite" className="text-[15px]">
        {keepWords(
          [getGroupName(group, isRunning), ...only.map((trait) => TRAIT_NAMES[trait])].join(' และ'),
        )}{' '}
        {formatCount(data.total)} คน
      </p>
      {data.records.length === 0 ? (
        <p className="py-8 text-center text-kram-soft">{explainEmpty(only, data)}</p>
      ) : (
        <ul className="mt-3 divide-y divide-kram-rule border-y border-kram-rule">
          {data.records.map((person, i) => (
            <li
              // The list has no public id, and names repeat
              key={`${data.page}-${i}`}
              className="grid gap-x-6 gap-y-0.5 py-2.5 text-[15px] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)]"
            >
              <p>
                <span className="font-semibold">
                  {person.prefix}
                  {person.name}
                </span>
                {person.age !== null && (
                  <span className="block text-sm text-kram-soft">อายุ {person.age} ปี</span>
                )}
              </p>
              <p>
                {describePlace(person)}
                <span className="block text-sm text-kram-soft">
                  {person.unitCode ? formatUnitName(person.unitName) : person.unitName}
                </span>
              </p>
              <p>
                {keepWords(
                  person.group === 'waiting'
                    ? describeNeeds(person, data.hasLastYear)
                    : describeRisks(person),
                )}
                {person.volunteer && (
                  <span className="block text-sm text-kram-soft">
                    {person.group === 'waiting' ? 'อสม. ผู้รับผิดชอบ' : 'ผู้คัดกรอง'} {person.volunteer}
                  </span>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      {data.pages > 1 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-kram-soft">
            หน้าที่ {formatCount(data.page)} จาก {formatCount(data.pages)} หน้า
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={pager}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              หน้าก่อน
            </button>
            <button
              type="button"
              className={pager}
              disabled={isPlaceholderData || page >= data.pages}
              onClick={() => setPage(page + 1)}
            >
              หน้าถัดไป
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
