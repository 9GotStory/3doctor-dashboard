import { formatCount, keepWords } from '@/features/overview/format';
import type { PersonalCompletenessResponse } from '@/types/api';
import { getFieldShares } from '../completeness';
import { ShareRow } from './share-row';

const TITLE = 'ร้อยละของประชากรในทะเบียนที่มีข้อมูลในแต่ละช่อง';

/** How complete each field of the registry is. */
export function FieldShareSection({ data }: { data: PersonalCompletenessResponse }) {
  return (
    <section aria-labelledby="field-share-heading">
      <h2 id="field-share-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ความครบถ้วนของข้อมูล')}
      </h2>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
        <h3 className="mb-3 text-[17px] font-semibold">
          {keepWords(`ประชากรในทะเบียน ${formatCount(data.people)} คน`)}
        </h3>
        <ul aria-label={TITLE} className="space-y-2.5">
          {getFieldShares(data).map(({ code, name, recorded, base, percent }) => (
            <ShareRow
              key={code}
              name={name}
              percent={percent}
              count={`${formatCount(recorded)} จาก ${formatCount(base)} คน`}
              columns="xl:grid-cols-[270px_minmax(0,1fr)_210px]"
            />
          ))}
        </ul>
      </div>
    </section>
  );
}
