import { formatCount, keepWords } from '@/features/overview/format';
import { ListButton } from '@/features/report/list-button';
import { SegmentedBar } from '@/features/report/segmented-bar';
import type { PersonalVulnerableResponse } from '@/types/api';
import { COUNTED, describeLiving, MEASURES, type ListFilters } from '../vulnerable';

/** Who is registered in the homes of older people. */
export function LivingSection({
  data,
  onOpenList,
}: {
  data: PersonalVulnerableResponse;
  onOpenList: (filters: ListFilters) => void;
}) {
  const { alone, onlyAged60, withOthers, unknown } = data.aged60Living;
  const known = alone + onlyAged60 + withOthers;
  const { aged80Alone } = data.district;
  return (
    <section aria-labelledby="living-heading">
      <h2 id="living-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        ผู้สูงอายุอยู่กับผู้ใดตามทะเบียน
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeLiving(data))}</p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
        {known > 0 && (
          <SegmentedBar
            title={`ผู้สูงอายุ ${formatCount(known)} คนที่มีบ้านเลขที่ แบ่งตามผู้ที่อยู่บ้านเดียวกันในทะเบียน`}
            segments={[
              { label: 'อยู่คนเดียวตามทะเบียน', count: alone, color: '#1e2e5c' },
              { label: 'อยู่กับผู้สูงอายุด้วยกันเท่านั้น', count: onlyAged60, color: '#6c80c9' },
              { label: 'อยู่กับผู้ที่มีอายุต่ำกว่า 60 ปีหรือไม่ทราบอายุ', count: withOthers, color: '#c9d3f0' },
            ]}
          />
        )}
        <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
          {aged80Alone > 0 && (
            <ListButton
              people={aged80Alone}
              who={MEASURES.aged80Alone.who}
              onClick={() => onOpenList(MEASURES.aged80Alone.filters)}
            />
          )}
          {alone > 0 && (
            <ListButton
              people={alone}
              who="ผู้สูงอายุที่อยู่คนเดียวตามทะเบียนทั้งหมด"
              onClick={() => onOpenList({ ...COUNTED, ageBand: '60-up', livingAlone: '1' })}
            />
          )}
        </div>
        <p className="mt-3 max-w-[90ch] text-sm text-kram-soft">
          {keepWords(
            `“อยู่คนเดียวตามทะเบียน” หมายถึงไม่มีผู้อื่นในทะเบียน 3 หมอที่มีบ้านเลขที่และหมู่เดียวกัน ผู้นั้นอาจมีญาติที่ไม่ได้อยู่ในทะเบียนอาศัยอยู่ด้วย จึงควรใช้เป็นรายชื่อสำหรับตรวจสอบ ไม่ใช่ข้อสรุป${unknown > 0 ? ` แผนภูมินี้ไม่รวมผู้สูงอายุ ${formatCount(unknown)} คนที่ทะเบียนไม่มีบ้านเลขที่หรือหมู่ที่ใช้ได้` : ''}`,
          )}
        </p>
      </div>
    </section>
  );
}
