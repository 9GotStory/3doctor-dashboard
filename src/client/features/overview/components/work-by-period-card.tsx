import { lazy, useId, useMemo } from 'react';
import { useKeptState } from '@/hooks/use-kept-state';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertCircle, ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { LazyChart } from '@/features/report/lazy-chart';
import { ChoiceButtons } from '@/features/report/unit-picking';
import { formatUnitName } from '@/lib/unit';
import type { DashboardTrendsResponse, WorkPeriod } from '@/types/api';
import { keepWords } from '../format';
import { dashboardTrendsQueryOptions } from '../queries';
import {
  buildColumns,
  buildUnitWork,
  describeColumn,
  describeMissingWork,
  describeWork,
  JOB_WORDS,
  type UnitWorkRow,
  type WorkColumn,
  type WorkJob,
} from '../work-by-period';

const importWorkColumns = () => import('./work-columns');
// Recharts is most of this tab's JavaScript, so it loads only when the card is opened
const WorkColumns = lazy(() => importWorkColumns().then((m) => ({ default: m.WorkColumns })));

const CHART_HEIGHT = 240;

const PERIODS: ReadonlyArray<{ value: WorkPeriod; label: string }> = [
  { value: 7, label: '7 วัน' },
  { value: 30, label: '30 วัน' },
  { value: 90, label: '90 วัน' },
  { value: 365, label: 'ทั้งปี' },
];

const JOBS = (['elderly', 'ncds', 'carb'] as const).map(
  (job) => [job, JOB_WORDS[job].name] as const,
);

function UnitWorkList({ title, rows }: { title: string; rows: UnitWorkRow[] }) {
  return (
    <div>
      <h3 className="mb-2 text-base font-semibold">{keepWords(title)}</h3>
      <ul className="text-[15px] sm:columns-2 sm:gap-10">
        {rows.map(({ code, name, percent, text }) => (
          <li
            key={code}
            className="grid min-h-8 break-inside-avoid grid-cols-[9.5rem_1fr_7rem] items-center gap-2.5 sm:grid-cols-[11rem_1fr_7rem]"
          >
            <span className="truncate" title={formatUnitName(name)}>
              {formatUnitName(name)}
            </span>
            <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-kram-track">
              <span
                className="block h-full rounded-full bg-kram-fill"
                style={{ width: `${percent}%`, minWidth: percent > 0 ? 4 : 0 }}
              />
            </span>
            <span className="whitespace-nowrap">{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The chart for screen readers, without the columns that hold no figure. */
function ColumnTable({ caption, columns }: { caption: string; columns: WorkColumn[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <tbody>
          {columns
            .filter(({ added }) => added !== null)
            .map((column) => {
              const { date, result, source } = describeColumn(column);
              return (
                <tr key={column.day}>
                  <th scope="row">{date}</th>
                  <td>{`${result} ${source ?? ''}`}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
    </div>
  );
}

function WorkResult({
  data,
  job,
  isRunning,
  hasTambonFilter,
}: {
  data: DashboardTrendsResponse;
  job: WorkJob;
  isRunning: boolean;
  hasTambonFilter: boolean;
}) {
  const work = data.jobs[job];
  const columns = useMemo(() => (work ? buildColumns(data, work) : []), [data, work]);
  const missing = describeMissingWork(data, work, isRunning);
  // Stays in place between jobs and periods, so that a change of its text is announced
  if (!work || missing) {
    return (
      <div className="space-y-5">
        <div aria-live="polite">
          <p className="py-6 text-[15px]">{keepWords(missing ?? '')}</p>
        </div>
      </div>
    );
  }

  const { headline, dates } = describeWork(data, work, job, isRunning);
  const units = buildUnitWork(data.days, work, job, isRunning);
  const isWeekly = columns.some(({ isWeek }) => isWeek);
  const axis = `${JOB_WORDS[job].axis}${isWeekly ? 'รายสัปดาห์' : 'รายวัน'} (คน)`;
  return (
    <div className="space-y-5">
      <div aria-live="polite">
        <p className="text-xl font-semibold leading-snug">{keepWords(headline)}</p>
        <p className="mt-0.5 text-[15px] text-kram-soft">
          {keepWords(dates)}
          {hasTambonFilter && ' นับทั้งหน่วยบริการ รวมหมู่บ้านนอกตำบลที่เลือก'}
        </p>
      </div>
      {work.days.length > 0 && (
        <figure className="min-w-0">
          <figcaption className="flex flex-wrap gap-x-5 text-sm text-kram-soft">
            <span>
              {keepWords(axis)}
              {isWeekly && ' วันที่ใต้แท่งคือวันสุดท้ายของสัปดาห์'}
            </span>
            {columns.some(({ isUnrecorded }) => isUnrecorded) && (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-3 bg-kram-track" />
                ไม่มีข้อมูลรายวัน
              </span>
            )}
          </figcaption>
          <LazyChart height={CHART_HEIGHT}>
            <div aria-hidden="true">
              <WorkColumns columns={columns} height={CHART_HEIGHT} />
            </div>
          </LazyChart>
          <ColumnTable caption={axis} columns={columns} />
        </figure>
      )}
      {units.rows.length > 1 && <UnitWorkList {...units} />}
    </div>
  );
}

/** ผลงานตามช่วงเวลา: work added in a period, and the units that did not move (ADR-0024). */
export function WorkByPeriodCard({
  budgetYear,
  tambons,
  units,
  isRunning,
}: {
  budgetYear?: string;
  tambons: string[];
  units: string[];
  /** The fiscal year on view has not ended. */
  isRunning: boolean;
}) {
  const panelId = useId();
  const [expanded, setExpanded] = useKeptState('workOpen', false);
  const [days, setDays] = useKeptState<WorkPeriod>('workPeriod', 7);
  const [job, setJob] = useKeptState<WorkJob>('workJob', 'elderly');

  const { data, isLoading, isPlaceholderData, isError, error, refetch } = useQuery({
    ...dashboardTrendsQueryOptions(budgetYear, days, tambons, units),
    enabled: expanded,
    placeholderData: keepPreviousData,
  });

  function handleToggle() {
    // Start the chunk alongside the data request; a failure surfaces in LazyChart
    if (!expanded) importWorkColumns().catch(() => undefined);
    setExpanded(!expanded);
  }

  return (
    <Card className="py-0 gap-0 overflow-hidden rounded-xl border-kram-rule text-kram-ink shadow-none">
      <CardHeader className="p-0">
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 sm:px-6 text-left hover:bg-kram-wash transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kram-fill ${
            expanded ? 'rounded-t-xl' : 'rounded-xl'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-semibold text-base">
              <TrendingUp className="size-4 text-kram-fill flex-shrink-0" aria-hidden="true" />
              <span>ผลงานตามช่วงเวลา</span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-sm font-medium text-kram-fill flex-shrink-0">
            <span>{expanded ? 'ซ่อน' : 'แสดง'}</span>
            {expanded ? (
              <ChevronUp className="size-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-4" aria-hidden="true" />
            )}
          </span>
        </button>
      </CardHeader>

      {expanded && (
        <CardContent id={panelId} className="pt-2 pb-5 px-4 sm:px-6 space-y-4 border-t">
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <ChoiceButtons label="งาน" options={JOBS} value={job} onChange={setJob} />
            <div
              role="group"
              aria-label="ช่วงเวลา"
              className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5 gap-0.5"
            >
              {PERIODS.map((opt) => {
                const active = days === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDays(opt.value)}
                    className={`min-h-10 px-3 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kram-fill ${
                      active ? 'bg-kram-fill text-white' : 'text-kram-soft hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isLoading ? (
            <div role="status">
              <span className="sr-only">กำลังโหลดผลงานตามช่วงเวลา…</span>
              <Skeleton className="h-[240px] md:h-[280px] w-full rounded-lg" />
            </div>
          ) : isError || data?.error ? (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
                <span>
                  {data?.error ??
                    (error instanceof Error ? error.message : 'โหลดผลงานตามช่วงเวลาไม่สำเร็จ')}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void refetch();
                }}
                className="self-start sm:self-auto h-10 sm:h-8"
              >
                ลองใหม่
              </Button>
            </div>
          ) : (
            data && (
              <div aria-busy={isPlaceholderData}>
                <WorkResult
                  data={data}
                  job={job}
                  isRunning={isRunning}
                  hasTambonFilter={tambons.length > 0}
                />
              </div>
            )
          )}
        </CardContent>
      )}
    </Card>
  );
}
