import { lazy, useCallback, useRef, type ReactNode } from 'react';
import type { NcdsStage } from '@shared/index';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatCount, formatDataDateTime, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { buildHeadline, getStageText, stageChartHeight, type NcdsProgress } from '../progress';
import { LazyChart } from './lazy-chart';

// Recharts is most of this tab's JavaScript; the headline must not wait for it
const StageChart = lazy(() => import('./stage-chart').then((m) => ({ default: m.StageChart })));

const LINK =
  'min-h-10 rounded-sm text-white underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

export function StageHeader({
  progress,
  year,
  budgetYear,
  updatedAt,
  selected,
  onSelect,
  onShowList,
  lastYearNote,
}: {
  progress: NcdsProgress;
  year: FiscalYearProgress;
  budgetYear: string;
  updatedAt: string | null;
  selected: NcdsStage | null;
  onSelect: (stage: NcdsStage | null) => void;
  onShowList: () => void;
  lastYearNote: ReactNode;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const chartRef = useRef<HTMLDivElement>(null);
  const toggle = useCallback(
    (stage: NcdsStage) => onSelect(stage === selected ? null : stage),
    [onSelect, selected],
  );
  const latest = formatDataDateTime(updatedAt);
  const facts = [
    ...(latest ? [`ข้อมูลล่าสุดเมื่อวันที่ ${latest}`] : []),
    ...(progress.unitCount > 0 ? [`จากหน่วยบริการ ${formatCount(progress.unitCount)} แห่ง`] : []),
  ];

  return (
    <section aria-label="ขั้นของงาน 5 บทบาท NCDs" className="bg-kram text-white">
      <div className="mx-auto max-w-[1240px] px-3.5 pb-7 pt-5 sm:px-6 lg:pt-8">
        <h2 className="text-[22px] font-semibold leading-normal lg:text-[30px]">
          <span className="mb-0.5 block text-base font-medium text-kram-pale lg:text-xl">
            {year.isRunning
              ? `ปีงบประมาณ ${budgetYear} ผ่านไปแล้ว ${year.elapsedDays} จาก ${year.totalDays} วัน`
              : `ผลงานเมื่อสิ้นปีงบประมาณ ${budgetYear}`}{' '}
            {keepWords('งาน NCDs มี 6 รายการ ได้แก่ การคัดกรองตนเองและงานตาม 5 บทบาท')}{' '}
          </span>
          {buildHeadline(progress, year.isRunning).map((part) => (
            <span key={part} className="inline-block">
              {keepWords(part)}
              {part.endsWith(' ') && '\u00a0'}
            </span>
          ))}
        </h2>
        {facts.length > 0 && <p className="mt-1.5 text-[15px] text-kram-pale">{facts.join(' ')}</p>}

        {progress.total > 0 && (
          <>
            <div
              ref={chartRef}
              role="group"
              tabIndex={-1}
              aria-label={`อสม. ${formatCount(progress.total)} คน จำแนกตามขั้นของงาน`}
              className="mt-5 outline-none"
            >
              <LazyChart height={stageChartHeight(wide)}>
                <StageChart
                  progress={progress}
                  selected={selected}
                  onToggle={toggle}
                  wide={wide}
                  isRunning={year.isRunning}
                />
              </LazyChart>
            </div>
            <div className="mt-1 flex min-h-10 flex-wrap items-center gap-x-5 text-sm text-kram-pale">
              <p role="status" className="max-w-[95ch] py-1">
                {keepWords(
                  selected
                    ? `รายชื่อด้านล่างแสดงเฉพาะ อสม. ในขั้น “${getStageText(year.isRunning)[selected].short}”`
                    : 'แถบแสดงจำนวน อสม. ในขั้นนั้นเทียบกับ อสม. ทั้งหมด กดที่แถบเพื่อดูรายชื่อเฉพาะ อสม. ในขั้นนั้น',
                )}
              </p>
              {selected && (
                <>
                  <button type="button" onClick={onShowList} className={LINK}>
                    ไปที่รายชื่อ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      // This button goes away, so focus moves to the bars it cleared
                      chartRef.current?.focus({ preventScroll: true });
                      onSelect(null);
                    }}
                    className={LINK}
                  >
                    แสดงทุกขั้น
                  </button>
                </>
              )}
            </div>
            {lastYearNote && <div className="mt-2 text-[15px]">{lastYearNote}</div>}
          </>
        )}
      </div>
    </section>
  );
}
