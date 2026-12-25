import { lazy, type ReactNode } from 'react';
import { NCDS_STAGES } from '@shared/index';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatCount, formatDataDateTime, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { buildHeadline, getStageText, stageChartHeight, type NcdsProgress } from '../progress';
import { LazyChart } from './lazy-chart';

// Recharts is most of this tab's JavaScript; the headline must not wait for it
const StageChart = lazy(() => import('./stage-chart').then((m) => ({ default: m.StageChart })));

/** The chart in figures, for screen readers. */
function StageTable({ progress, isRunning }: { progress: NcdsProgress; isRunning: boolean }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{`อสม. ${formatCount(progress.total)} คน จำแนกตามขั้นของงาน`}</caption>
        <thead>
          <tr>
            <th scope="col">ขั้นของงาน</th>
            <th scope="col">จำนวน อสม. (คน)</th>
            <th scope="col">ร้อยละ</th>
          </tr>
        </thead>
        <tbody>
          {NCDS_STAGES.map((stage) => (
            <tr key={stage}>
              <th scope="row">{getStageText(isRunning)[stage].name}</th>
              <td>{formatCount(progress.stages[stage])}</td>
              <td>{((progress.stages[stage] / progress.total) * 100).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StageHeader({
  progress,
  year,
  budgetYear,
  updatedAt,
  lastYearNote,
}: {
  progress: NcdsProgress;
  year: FiscalYearProgress;
  budgetYear: string;
  updatedAt: string | null;
  lastYearNote: ReactNode;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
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
            <div className="mt-5">
              <LazyChart height={stageChartHeight(wide)}>
                <div aria-hidden="true">
                  <StageChart progress={progress} wide={wide} isRunning={year.isRunning} />
                </div>
              </LazyChart>
            </div>
            <StageTable progress={progress} isRunning={year.isRunning} />
            <p className="mt-1 max-w-[95ch] text-sm text-kram-pale">
              {keepWords('แถบแสดงจำนวน อสม. ในขั้นนั้นเทียบกับ อสม. ทั้งหมด')}
            </p>
            {lastYearNote && <div className="mt-2 text-[15px]">{lastYearNote}</div>}
          </>
        )}
      </div>
    </section>
  );
}
