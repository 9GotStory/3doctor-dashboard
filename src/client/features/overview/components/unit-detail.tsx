import { useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { formatUnitName } from '@/lib/unit';
import { formatCount, formatShortPercent, keepWords, NO_DATA_LABEL } from '../format';
import { dashboardUnitDetailQueryOptions } from '../queries';
import { CARB_ITEM_LABELS, NCDS_ITEM_LABELS } from '../roster';
import { buildTalkingPoints, formatVillage } from '../talking-points';
import { Meter } from './meter';

export type DrilldownModuleTab = 'ncds' | 'carb' | 'elderly';

type UnitRow = DashboardOverviewUnitRow;

const VILLAGES_SHOWN = 8;
const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';

interface CountBar {
  name: string;
  percent: number;
  value: string;
  previousPercent?: number | null;
}

function CountBars({ bars, previousYear }: { bars: CountBar[]; previousYear: string | null }) {
  // One width for all values keeps the bars of a list the same length
  const valueWidth = `${Math.max(0, ...bars.map((bar) => bar.value.length)) + 1}ch`;
  return (
    <ul className="space-y-1.5 text-sm">
      {bars.map((bar, i) => (
        <li
          key={i}
          className="grid grid-cols-[minmax(0,1.9fr)_minmax(56px,1fr)_auto] items-center gap-x-2.5 lg:max-xl:grid-cols-[minmax(0,1fr)_auto]"
        >
          <span className="leading-snug lg:max-xl:col-span-2">{keepWords(bar.name)}</span>
          <Meter percent={bar.percent} todayPercent={null} previousPercent={bar.previousPercent} />
          <span className="text-right font-semibold" style={{ minWidth: valueWidth }}>
            {bar.value}
          </span>
          {bar.previousPercent != null && (
            <span className="sr-only">
              สิ้นปี {previousYear} ทำได้ {formatShortPercent(bar.previousPercent)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function itemBars(
  labels: readonly string[],
  done: readonly number[],
  total: number,
  previousDone: readonly number[] | undefined,
  previousTotal: number,
): CountBar[] {
  return labels.map((name, i) => ({
    name,
    percent: ((done[i] ?? 0) / total) * 100,
    value: `${formatCount(done[i] ?? 0)}/${formatCount(total)}`,
    previousPercent: previousTotal > 0 ? ((previousDone?.[i] ?? 0) / previousTotal) * 100 : null,
  }));
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-1.5 text-[15px] font-semibold">{keepWords(title)}</h3>
      {children}
    </section>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="mt-2 text-sm text-kram-soft">{children}</p>
);
const NoData = () => <p className="text-sm text-kram-soft">{NO_DATA_LABEL}</p>;

/** What an opened roster row shows: points to raise, then the counts behind each job (#83). */
export function UnitDetail({
  row,
  rows,
  previous,
  previousYear,
  budgetYear,
  tambons,
  ready,
  onDrillDown,
}: {
  row: UnitRow;
  /** Every unit in the roster, for the rank. */
  rows: readonly UnitRow[];
  previous: UnitRow | undefined;
  previousYear: string | null;
  budgetYear: string;
  tambons: string[];
  /** `false` while the roster still shows the previous area or year. */
  ready: boolean;
  onDrillDown?: (unitCode: string, tab: DrilldownModuleTab) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const query = useQuery({
    ...dashboardUnitDetailQueryOptions(budgetYear, row.unitCode, tambons),
    enabled: ready,
  });
  const detail = query.data && !query.data.error ? query.data : undefined;
  // Counted, not `isError`: a retry sets the query back to pending and would unmount its own button
  const failed = !detail && (query.errorUpdateCount > 0 || Boolean(query.data?.error));
  const waitVillages = detail?.waitVillages ?? [];
  const villages = waitVillages.filter((v) => v.villageNo !== null);
  const waitingWithoutVillage = waitVillages
    .filter((v) => v.villageNo === null)
    .reduce((sum, v) => sum + v.count, 0);
  const withTambon = row.coveredTambons.length > 1;
  const mostWaiting = Math.max(1, ...villages.map((v) => v.count));

  async function retry() {
    const result = await query.refetch();
    if (result.isSuccess && !result.data.error) containerRef.current?.focus();
  }

  const points = buildTalkingPoints(row, rows, waitVillages);
  const unitName = formatUnitName(row.unitName);
  const links: Array<{ tab: DrilldownModuleTab; label: string; primary?: boolean }> = [
    { tab: 'elderly', label: 'เปิดรายชื่อผู้สูงอายุที่รอคัดกรอง', primary: true },
    { tab: 'ncds', label: 'เปิดรายชื่อ อสม. งาน NCDs' },
    { tab: 'carb', label: 'เปิดรายชื่อ อสม. งานนับคาร์บ' },
  ];

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      className="grid gap-x-[30px] gap-y-5 outline-none lg:grid-cols-[250px_repeat(3,minmax(0,1fr))_24px]"
    >
      {failed && (
        <p role="alert" className="text-[15px] lg:col-span-full">
          โหลดยอดรายหมู่บ้านและจำนวนประชาชนไม่สำเร็จ{' '}
          <button
            type="button"
            aria-disabled={query.isFetching}
            onClick={() => {
              if (!query.isFetching) void retry();
            }}
            className={`min-h-10 rounded-sm text-kram-fill underline underline-offset-4 ${FOCUS_RING}`}
          >
            {query.isFetching ? 'กำลังโหลด…' : 'ลองใหม่'}
          </button>
        </p>
      )}
      <Section title="ประเด็นที่ควรหารือกับหน่วยบริการนี้">
        {points.length === 0 ? (
          <NoData />
        ) : (
          <ul className="list-disc space-y-1.5 pl-[18px] text-[15px] marker:text-kram-fill">
            {points.map((point) => (
              <li key={point}>{keepWords(point)}</li>
            ))}
          </ul>
        )}
        {onDrillDown && (
          <div className="mt-3 grid gap-2">
            {links.map(({ tab, label, primary }) => (
              <button
                key={tab}
                type="button"
                aria-label={`${label} ของ ${unitName}`}
                onClick={() => onDrillDown(row.unitCode, tab)}
                className={`min-h-10 rounded-lg border px-3 py-1.5 text-[15px] font-semibold ${FOCUS_RING} ${
                  primary
                    ? 'border-kram-fill bg-kram-fill text-white hover:bg-kram'
                    : 'border-kram-control bg-white text-kram-fill hover:border-kram-fill'
                }`}
              >
                {keepWords(label)}
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="ผู้รอคัดกรองรายหมู่บ้าน (คน)">
        {row.elderlyCoveragePercent === null ? (
          <NoData />
        ) : (
          <>
            <div role="status">
              {query.isPending && <p className="text-sm text-kram-soft">กำลังโหลดยอดรายหมู่บ้าน…</p>}
              {detail && waitVillages.length === 0 && (
                <p className="text-sm text-kram-soft">{keepWords('ไม่มีผู้สูงอายุที่รอคัดกรอง')}</p>
              )}
            </div>
            <CountBars
              previousYear={null}
              bars={villages.slice(0, VILLAGES_SHOWN).map((village) => ({
                name: formatVillage(village, withTambon),
                percent: (village.count / mostWaiting) * 100,
                value: formatCount(village.count),
              }))}
            />
            {villages.length > VILLAGES_SHOWN && (
              <Note>และอีก {formatCount(villages.length - VILLAGES_SHOWN)} หมู่บ้าน</Note>
            )}
            {waitingWithoutVillage > 0 && (
              <Note>
                ไม่ระบุหมู่บ้าน <b>{formatCount(waitingWithoutVillage)}</b> คน
              </Note>
            )}
            <Note>
              {keepWords('คัดกรองแล้ว')} <b>{formatCount(row.elderlyScreened)}</b> คน พบความเสี่ยง{' '}
              <b>{formatCount(row.elderlyRisk)}</b> คน
            </Note>
          </>
        )}
      </Section>

      <Section title="จำนวน อสม. ที่ทำแต่ละบทบาทแล้ว">
        {row.ncdsTotal === 0 ? (
          <NoData />
        ) : (
          <>
            <CountBars
              previousYear={previousYear}
              bars={itemBars(
                NCDS_ITEM_LABELS,
                row.ncdsDone,
                row.ncdsTotal,
                previous?.ncdsDone,
                previous?.ncdsTotal ?? 0,
              )}
            />
            {detail?.citizensScreened != null && (
              <Note>
                {keepWords('ประชาชนอายุ 35 ปีขึ้นไปที่ได้รับการคัดกรองแล้ว')}{' '}
                <b>{formatCount(detail.citizensScreened)}</b> คน
              </Note>
            )}
          </>
        )}
      </Section>

      <Section title="จำนวน อสม. ที่นับคาร์บแล้ว">
        {row.carbTotal === 0 ? (
          <NoData />
        ) : (
          <>
            <CountBars
              previousYear={previousYear}
              bars={itemBars(
                CARB_ITEM_LABELS,
                row.carbDone,
                row.carbTotal,
                previous?.carbDone,
                previous?.carbTotal ?? 0,
              )}
            />
            {detail?.citizensInvited != null && (
              <Note>
                {keepWords('ประชาชนที่ได้รับการชวนให้นับคาร์บแล้ว')}{' '}
                <b>{formatCount(detail.citizensInvited)}</b> คน
              </Note>
            )}
          </>
        )}
      </Section>
    </div>
  );
}
