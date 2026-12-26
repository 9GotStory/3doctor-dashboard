import { formatCount, keepWords } from '@/features/overview/format';
import { SegmentedBar } from '@/features/report/segmented-bar';
import type { PersonalVulnerableResponse } from '@/types/api';
import { COUNTED, MEASURES, type ListFilters } from '../vulnerable';
import { PeopleButton } from './people-button';

/** Who is registered in the homes of older people. */
export function LivingSection({
  data,
  onOpenList,
}: {
  data: PersonalVulnerableResponse;
  onOpenList: (filters: ListFilters) => void;
}) {
  const { alone, onlyAged60, withOthers } = data.aged60Living;
  const known = alone + onlyAged60 + withOthers;
  const { aged80Alone } = data.district;
  return (
    <section aria-labelledby="living-heading">
      <h2 id="living-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('การอยู่อาศัยของผู้สูงอายุตามทะเบียน')}
      </h2>
      {known === 0 ? (
        <p className="mt-1">{keepWords('ทะเบียนไม่มีบ้านเลขที่ที่ใช้ได้ของผู้สูงอายุ')}</p>
      ) : (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
          <SegmentedBar
            title={`ผู้สูงอายุ ${formatCount(known)} คน`}
            segments={[
              { label: 'อยู่คนเดียว', count: alone, color: '#1e2e5c' },
              { label: 'อยู่กับผู้สูงอายุด้วยกัน', count: onlyAged60, color: '#6c80c9' },
              { label: 'อยู่กับคนวัยอื่น', count: withOthers, color: '#c9d3f0' },
            ]}
          />
          <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
            {aged80Alone > 0 && (
              <PeopleButton
                people={aged80Alone}
                label="อายุ 80 ปีขึ้นไปและอยู่คนเดียว"
                who={MEASURES.aged80Alone.who}
                onClick={() => onOpenList(MEASURES.aged80Alone.filters)}
              />
            )}
            {alone > 0 && (
              <PeopleButton
                people={alone}
                label="อยู่คนเดียวทั้งหมด"
                who="ผู้สูงอายุที่อยู่คนเดียวตามทะเบียนทั้งหมด"
                onClick={() => onOpenList({ ...COUNTED, ageBand: '60-up', livingAlone: '1' })}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
