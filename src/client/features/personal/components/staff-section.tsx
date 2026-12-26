import { useState } from 'react';
import { keepWords } from '@/features/overview/format';
import type { PersonalDoctorsResponse } from '@/types/api';
import { describeFewPeople, describeStaff, getStaffRows } from '../doctors';
import { RankedBars } from './ranked-bars';
import { ShowAll } from './show-all';

const FIRST_NAMES = 15;

/** How many people each doctor 2 has by name, and doctor 3 in words. */
export function StaffSection({ data }: { data: PersonalDoctorsResponse }) {
  const [showsAll, setShowsAll] = useState(false);
  const rows = getStaffRows(data);
  const note = describeFewPeople(data);
  return (
    <section aria-labelledby="staff-heading">
      <h2 id="staff-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('หมอคนที่ 2 และหมอคนที่ 3 แต่ละคนดูแลประชากรกี่คน')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeStaff(data))}</p>
      {rows.length > 0 && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
          <h3 className="mb-2 text-[17px] font-semibold">
            {keepWords('ประชากรในทะเบียนที่หมอคนที่ 2 แต่ละคนดูแล')}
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
          {note && <p className="mt-3 max-w-[110ch] text-sm text-kram-soft">{keepWords(note)}</p>}
        </div>
      )}
    </section>
  );
}
