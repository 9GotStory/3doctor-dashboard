import { formatCount, keepWords } from '@/features/overview/format';
import { formatRates, type DailyRate } from '@/features/report/daily-rate';
import type { CarbRates } from '../progress';

function RateBar({
  label,
  figure,
  rate,
  widest,
  tone,
}: {
  label: string;
  figure: string;
  rate: number;
  widest: number;
  tone: string;
}) {
  return (
    <div className="mt-1.5 items-center gap-x-3 sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)]">
      <dt className="text-sm text-kram-soft">{label}</dt>
      <dd className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`h-3 shrink-0 rounded-full ${tone}`}
          // The rest of the row holds the figure
          style={{ width: `${(rate / widest) * 50}%`, minWidth: rate > 0 ? 4 : undefined }}
        />
        <span className="whitespace-nowrap font-semibold">{figure}</span>
      </dd>
    </div>
  );
}

function Rate({ title, rate }: { title: string; rate: DailyRate }) {
  const widest = Math.max(rate.soFar, rate.needed);
  const { soFar, needed, period } = formatRates(rate);
  return (
    <li>
      <p className="text-[15px]">{keepWords(title)}</p>
      <dl className="text-[15px]">
        <RateBar
          label="เฉลี่ยที่ผ่านมา"
          figure={`${period} ${soFar}`}
          rate={rate.soFar}
          widest={widest}
          tone="bg-[#8798d6]"
        />
        {rate.needed > 0 && (
          <RateBar
            label="ต้องทำได้ต่อจากนี้"
            figure={`${period} ${needed}`}
            rate={rate.needed}
            widest={widest}
            tone="bg-kram-fill"
          />
        )}
      </dl>
      {rate.needed === 0 && <p className="mt-1 text-sm text-kram-soft">ไม่น้อยกว่าผลงานตลอดปีก่อนแล้ว</p>}
    </li>
  );
}

/** The rate so far beside the rate that would equal last year, on one scale per pair. */
export function RateComparison({
  rates: { citizens, volunteers },
  remainingDays,
  previousYear,
}: {
  rates: CarbRates;
  remainingDays: number;
  previousYear: string;
}) {
  return (
    <>
      <h3 className="text-[17px] font-semibold">
        {keepWords(`ต้องเร่งเท่าใดจึงจะเท่ากับผลงานปีงบประมาณ ${previousYear}`)}
      </h3>
      <ul className="mt-3 space-y-4">
        {citizens && (
          <Rate
            title={`ประชาชนได้รับการนับคาร์บแล้ว ${formatCount(citizens.done)} คน จากผลงานปีก่อน ${formatCount(citizens.goal)} คน`}
            rate={citizens}
          />
        )}
        {volunteers && (
          <Rate
            title={`อสม. ที่เริ่มนับคาร์บให้ประชาชนแล้ว ${formatCount(volunteers.done)} คน จากปีก่อน ${formatCount(volunteers.goal)} คน`}
            rate={volunteers}
          />
        )}
      </ul>
      <p className="mt-3 text-sm text-kram-soft">
        คำนวณจากเวลาที่เหลืออีก {formatCount(remainingDays)} วัน โดยถือว่างานกระจายเท่ากันตลอดปี
        ใช้ดูจังหวะของงานเท่านั้น ไม่ใช่เป้าหมายที่ทางการกำหนด
      </p>
    </>
  );
}
