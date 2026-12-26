import { useState } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import type { PersonalDoctorsResponse } from '@/types/api';
import { describeStaff, getStaffRows } from '../doctors';
import { RankedBars } from './ranked-bars';
import { ShowAll } from './show-all';

const FIRST_NAMES = 15;

/** How many people each doctor 2 has by name, and doctor 3 in one sentence. */
export function StaffSection({ data }: { data: PersonalDoctorsResponse }) {
  const [showsAll, setShowsAll] = useState(false);
  const rows = getStaffRows(data);
  return (
    <section aria-labelledby="staff-heading">
      <h2 id="staff-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ประชากรในความดูแลของหมอคนที่ 2 และหมอคนที่ 3')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeStaff(data))}</p>
      {rows.length > 0 && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
          <h3 className="mb-2 text-[17px] font-semibold">
            {keepWords(`หมอคนที่ 2 (รพ.สต.) ${formatCount(rows.length)} ชื่อ`)}
          </h3>
          <RankedBars
            rows={showsAll ? rows : rows.slice(0, FIRST_NAMES)}
            most={rows[0]?.count ?? 0}
            label="จำนวนประชากรในทะเบียนที่หมอคนที่ 2 แต่ละคนดูแล"
          />
          <ShowAll
            what="รายชื่อ"
            counter="ชื่อ"
            first={FIRST_NAMES}
            total={rows.length}
            showsAll={showsAll}
            onToggle={() => setShowsAll(!showsAll)}
          />
        </div>
      )}
    </section>
  );
}
