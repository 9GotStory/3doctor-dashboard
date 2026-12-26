import { formatCount, keepWords } from '@/features/overview/format';
import type { PersonalCompletenessResponse } from '@/types/api';
import { describeFields, getFieldShares } from '../completeness';

import { ShareRow } from './share-row';

const TITLE = 'ร้อยละของประชากรในทะเบียนที่มีข้อมูลในแต่ละช่อง';

/** How complete each field of the registry is. */
export function FieldShareSection({ data }: { data: PersonalCompletenessResponse }) {
  return (
    <section aria-labelledby="field-share-heading">
      <h2 id="field-share-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ข้อมูลช่องใดยังบันทึกไม่ครบ')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeFields(data))}</p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
        <h3 className="mb-3 text-[17px] font-semibold">{keepWords(TITLE)}</h3>
        <ul aria-label={TITLE} className="space-y-2.5">
          {getFieldShares(data).map(({ code, name, recorded, base, percent }) => (
            <ShareRow
              key={code}
              name={name}
              percent={percent}
              count={`${formatCount(recorded)} จาก ${formatCount(base)} คน`}
              columns="xl:grid-cols-[270px_minmax(0,1fr)_250px]"
            />
          ))}
        </ul>
        <p className="mt-4 max-w-[110ch] text-sm text-kram-soft">
          {keepWords(
            'แถบเต็มความกว้างหมายถึงร้อยละ 100 เบอร์โทรศัพท์ที่ใช้ได้คือเลข 10 หลักที่ขึ้นต้นด้วย 0 ช่องโรคประจำตัวนับผู้ที่มีบันทึกโรคอย่างน้อย 1 โรค เพราะทะเบียนไม่ได้แยกผู้ที่ไม่มีโรคออกจากผู้ที่ยังไม่ได้บันทึก',
          )}
        </p>
      </div>
    </section>
  );
}
