import { useQuery } from '@tanstack/react-query';
import { countJobsStarted } from '@shared/index';
import { CareNotice } from '@/features/report/care-notice';
import {
  describeMissing,
  describeNextStep,
  describeNotScreened,
  NEXT_STEP,
  NOT_ON_REPORT,
} from '@/features/report/next-step';
import {
  Blank,
  ListTable,
  Pager,
  RowTitle,
  SearchBox,
  type Column,
} from '@/features/report/list-parts';
import { takePage } from '@/features/report/use-page';
import { UNKNOWN_VILLAGE_NAME } from '@/features/report/villages';
import { useKeptState } from '@/hooks/use-kept-state';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { formatCount, keepWords } from '../format';
import { unitVolunteersQueryOptions } from '../queries';
import { CARB_ITEM_LABELS, NCDS_ITEM_LABELS } from '../roster';
import { formatVillage } from '../talking-points';
import {
  describeUnmatched,
  startSteps,
  startWords,
  type OpenPeople,
  type UnitVolunteer,
} from '../volunteer-start';
import { LoadFailed } from './load-failed';

const countPeople = (volunteers: readonly UnitVolunteer[]) =>
  volunteers.reduce((sum, { people }) => sum + people, 0);

function describeShared({ name, sharedBy }: UnitVolunteer): string | undefined {
  if (sharedBy === 1) return undefined;
  return `${name ? 'ชื่อซ้ำ ' : ''}${formatCount(sharedBy)} คน แยกผลงานไม่ได้`;
}

/** Opens the people waiting with the อสม.; plain text without any. */
function VolunteerName({
  volunteer: { name, screenerHash },
  isRunning,
  onOpen,
}: {
  volunteer: UnitVolunteer;
  isRunning: boolean;
  onOpen: ((screenerHash: string) => void) | undefined;
}) {
  if (!onOpen || screenerHash === null) return name || 'ไม่มีชื่อ';
  return (
    <button
      type="button"
      onClick={() => onOpen(screenerHash)}
      className="-my-2 min-h-10 rounded-sm text-left text-kram-fill underline underline-offset-4 hover:text-kram focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
    >
      {name}
      <span className="sr-only"> ดูรายชื่อ{startWords(isRunning).waiting}</span>
    </button>
  );
}

/** What is missing or done in a job, and the ขั้นต่อไป (ADR-0028). */
function WorkLeft({ state, nextStep }: { state: string | null; nextStep: string | null }) {
  return (
    <>
      {state && <span className="mt-1 block text-sm">{keepWords(state)}</span>}
      {nextStep && (
        <span className="mt-0.5 block text-sm">
          <span className="text-kram-soft">{NEXT_STEP}</span>{' '}
          <span className="font-semibold">{keepWords(nextStep)}</span>
        </span>
      )}
    </>
  );
}

/** Items done of a report: one small block per item, and the figures beside them. */
function ItemsDone({ done, items }: { done: number; items: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <span aria-hidden="true" className="flex gap-[3px]">
        {Array.from({ length: items }, (_, i) => (
          <span
            key={i}
            className={`h-[11px] w-[13px] rounded-[3px] ${i < done ? 'bg-kram-fill' : 'bg-kram-track'}`}
          />
        ))}
      </span>
      <span className={done > 0 ? '' : 'text-kram-soft'}>
        {done} จาก {items}
      </span>
    </span>
  );
}

/** One of the two reports of items: how many are done, which are missing, and what comes next. */
function ItemJob({
  job,
  volunteer,
  isYearEnded,
}: {
  job: 'ncds' | 'carb';
  volunteer: UnitVolunteer;
  isYearEnded: boolean;
}) {
  const [done, missing, items] =
    job === 'ncds'
      ? [volunteer.ncdsDone, volunteer.ncdsMissing, NCDS_ITEM_LABELS]
      : [volunteer.carbDone, volunteer.carbMissing, CARB_ITEM_LABELS];
  if (missing === null && volunteer.sharedBy === 1) {
    return <span className="text-kram-soft">{NOT_ON_REPORT}</span>;
  }
  return (
    <>
      <ItemsDone done={done} items={items.length} />
      <WorkLeft
        state={missing && describeMissing(job, missing, isYearEnded)}
        nextStep={describeNextStep(job, volunteer.nextSteps)}
      />
    </>
  );
}

/** Elderly people screened of all under the name. The bar is as long as there are people. */
function ElderlyScreened({
  volunteer,
  most,
  isYearEnded,
  isWholeUnit,
}: {
  volunteer: UnitVolunteer;
  most: number;
  isYearEnded: boolean;
  /** `false` when people may wait with the อสม. in a tambon that is not chosen. */
  isWholeUnit: boolean;
}) {
  const { screened, waiting, sharedBy, nextSteps } = volunteer;
  const all = screened + waiting;
  // Who waits under a shared name is stated below the list, so there is no total to give here
  const isShared = sharedBy > 1;
  if (all === 0 && !isShared) return <Blank>ไม่มีผู้สูงอายุในบัญชี</Blank>;
  // Nobody waiting here says nothing about the people behind a shared name or in another tambon
  const isKnown = waiting > 0 || (isWholeUnit && !isShared);
  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-x-2.5">
        <span aria-hidden="true" className="h-[11px] w-[72px] lg:w-[96px]">
          <span
            className="flex h-full gap-0.5 *:min-w-1 *:rounded-[3px]"
            style={{ width: `${(all / most) * 100}%` }}
          >
            {screened > 0 && <span className="bg-kram-fill" style={{ flex: screened }} />}
            {waiting > 0 && <span className="bg-[#c3cbe0]" style={{ flex: waiting }} />}
          </span>
        </span>
        <span className={`whitespace-nowrap ${screened > 0 ? '' : 'text-kram-soft'}`}>
          {isShared
            ? `คัดกรองแล้ว ${formatCount(screened)} คน`
            : `${formatCount(screened)} จาก ${formatCount(all)} คน`}
        </span>
      </span>
      <WorkLeft
        state={isKnown ? describeNotScreened(waiting, isYearEnded) : null}
        nextStep={describeNextStep('elderly', nextSteps)}
      />
    </>
  );
}

/** Every อสม. of the one service unit on view, with the three jobs side by side (ADR-0026). */
export function UnitVolunteerList({
  unit,
  budgetYear,
  tambons,
  onOpenPeople,
}: {
  unit: DashboardOverviewUnitRow;
  budgetYear: string;
  tambons: string[];
  onOpenPeople?: OpenPeople;
}) {
  // What was chosen for one area is not meant for another
  const area = [budgetYear, unit.unitCode, ...tambons].join('|');
  const [view, setView] = useKeptState<{ jobs: number | null; search: string; page: number }>(
    `volunteers|${area}`,
    { jobs: null, search: '', page: 1 },
  );
  const { jobs } = view;
  const search = view.search.trim().toLowerCase();
  const isWide = useMediaQuery('(min-width: 1024px)');
  const { data, errorUpdateCount, isFetching, refetch } = useQuery(
    unitVolunteersQueryOptions(budgetYear, unit.unitCode, tambons),
  );

  if (!data) {
    // Counted, not `isError`: a retry sets the query back to pending
    return errorUpdateCount > 0 ? (
      <div className="border-t border-kram-rule">
        <LoadFailed isRetrying={isFetching} onRetry={refetch}>
          โหลดรายชื่อ อสม. ไม่สำเร็จ
        </LoadFailed>
      </div>
    ) : (
      <div role="status" className="h-[900px] border-t border-kram-rule">
        <span className="sr-only">กำลังโหลดรายชื่อ อสม.…</span>
      </div>
    );
  }
  if (!data.volunteers) return null;

  const { volunteers, waitingUnmatched, registryStatus, isYearEnded } = data;
  const isRunning = !isYearEnded;
  const withTambon = unit.coveredTambons.length > 1;
  const placeOf = ({ village }: UnitVolunteer) =>
    village ? formatVillage(village, withTambon) : '';
  const filters = [
    { key: null, label: 'ทุกคน', people: countPeople(volunteers) },
    ...startSteps(isRunning)
      .slice(0, 4)
      .map(({ short }, i) => ({
        key: i,
        label: short,
        people: countPeople(volunteers.filter((v) => countJobsStarted(v) === i)),
      }))
      .filter(({ people }) => people > 0),
  ];
  const found = volunteers.filter(
    (v) =>
      (jobs === null || countJobsStarted(v) === jobs) &&
      [v.name, placeOf(v)].some((text) => text.toLowerCase().includes(search)),
  );
  const shown = takePage(found, view.page, isWide ? 20 : 10);
  const most = Math.max(1, ...volunteers.map(({ screened, waiting }) => screened + waiting));

  const columns: readonly [Column<UnitVolunteer>, ...Column<UnitVolunteer>[]] = [
    {
      name: 'อสม.',
      cell: (v) => (
        <RowTitle
          name={
            <VolunteerName
              volunteer={v}
              isRunning={isRunning}
              onOpen={onOpenPeople && ((hash) => onOpenPeople(unit.unitCode, hash))}
            />
          }
          note={describeShared(v)}
        />
      ),
    },
    { name: 'หมู่บ้าน', cell: (v) => placeOf(v) || <Blank>{UNKNOWN_VILLAGE_NAME}</Blank> },
    {
      name: '5 บทบาท NCDs',
      cell: (v) => <ItemJob job="ncds" volunteer={v} isYearEnded={isYearEnded} />,
    },
    {
      name: 'นับคาร์บ',
      cell: (v) => <ItemJob job="carb" volunteer={v} isYearEnded={isYearEnded} />,
    },
    {
      name: 'คัดกรองผู้สูงอายุ',
      cell: (v) => (
        <ElderlyScreened
          volunteer={v}
          most={most}
          isYearEnded={isYearEnded}
          isWholeUnit={!withTambon || tambons.length === 0}
        />
      ),
    },
  ];

  return (
    <div>
      <div className="mx-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-t border-kram-rule pb-3 pt-4 sm:mx-[22px]">
        <div role="group" aria-label="จำนวนงานที่เริ่มแล้ว" className="flex flex-wrap gap-2 text-[15px]">
          {filters.map(({ key, label, people }) => (
            <button
              key={label}
              type="button"
              aria-pressed={jobs === key}
              onClick={() => setView({ ...view, jobs: key, page: 1 })}
              className={`min-h-10 rounded-full border px-3.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill ${
                jobs === key
                  ? 'border-kram-fill bg-kram-fill text-white'
                  : 'border-kram-control bg-white hover:border-kram-fill'
              }`}
            >
              {label} <b className="ml-1 font-semibold">{formatCount(people)}</b>
            </button>
          ))}
        </div>
        <div className="w-full lg:w-[270px]">
          <SearchBox
            placeholder="ชื่อ อสม. หรือหมู่บ้าน"
            value={view.search}
            onChange={(typed) => setView({ ...view, search: typed, page: 1 })}
          />
        </div>
      </div>
      {registryStatus !== null && registryStatus !== 'ok' && (
        <div className="px-4 sm:px-[22px]">
          <CareNotice
            problem={registryStatus}
            isRetrying={isFetching}
            onRetry={registryStatus === 'failed' ? refetch : undefined}
          />
        </div>
      )}
      <p role="status" className="sr-only">
        พบ อสม. {formatCount(countPeople(found))} คน
      </p>
      <div className="border-t border-kram-rule lg:[&_tr>:first-child]:pl-[22px] lg:[&_tr>:last-child]:pr-[22px]">
        {found.length === 0 ? (
          <p className="px-4 py-10 text-center text-[15px] text-kram-soft">
            ไม่พบ อสม. ที่ตรงกับเงื่อนไข โปรดเปลี่ยนตัวกรองหรือคำค้นหา
          </p>
        ) : (
          <ListTable
            caption="รายชื่อ อสม. และงานทั้ง 3"
            columns={columns}
            rows={shown.rows}
            getKey={(v, i) => `${v.name}|${i}`}
          />
        )}
      </div>
      <Pager
        page={shown.page}
        pages={shown.pages}
        onChange={(page) => setView({ ...view, page })}
      />
      {waitingUnmatched > 0 && (
        <p className="border-t border-kram-rule px-4 py-3.5 text-[15px] sm:px-[22px]">
          {keepWords(describeUnmatched(waitingUnmatched, isRunning))}
        </p>
      )}
    </div>
  );
}
