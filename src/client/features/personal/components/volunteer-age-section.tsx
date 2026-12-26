import { formatCount, formatShare, keepWords } from '@/features/overview/format';
import type { PersonalDoctorsResponse } from '@/types/api';
import {
  countOlderVolunteers,
  describePeopleOfOlder,
  getAgeColumns,
  getUnitVolunteerAges,
} from '../doctors';
import { COLUMN_COLORS } from './chart-colors';
import { ChartKey } from './chart-key';
import { CountColumns } from './count-columns';
import { ShareRow } from './share-row';

/** How old the อสม. are, of whom the registry gives an age. */
export function VolunteerAgeSection({ data }: { data: PersonalDoctorsResponse }) {
  const { volunteers } = data;
  const { known, aged60, percent } = countOlderVolunteers(volunteers);
  const line = known === 0 ? 'ยังไม่ทราบอายุของ อสม.' : describePeopleOfOlder(data);
  return (
    <section aria-labelledby="volunteer-age-heading">
      <h2 id="volunteer-age-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('อายุของ อสม.')}
      </h2>
      {line && <p className="mt-1">{keepWords(line)}</p>}
      {known > 0 && (
        <div className="mt-4 grid gap-x-8 gap-y-6 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5 lg:grid-cols-2">
          <CountColumns
            title={`อสม. ที่ทราบอายุ ${formatCount(known)} คน`}
            caption="จำนวน อสม. จำแนกตามช่วงอายุ"
            axis="ช่วงอายุ"
            columns={getAgeColumns(volunteers)}
          >
            <ChartKey
              items={[
                {
                  name: `อายุ 60 ปีขึ้นไป ${formatCount(aged60)} คน${percent === null ? '' : ` (${formatShare(percent)})`}`,
                  color: COLUMN_COLORS.marked,
                },
              ]}
            />
          </CountColumns>
          <div className="min-w-0">
            <h3 className="mb-3 text-[17px] font-semibold">
              {keepWords('อสม. ที่มีอายุ 60 ปีขึ้นไป จำแนกตามหน่วยบริการ')}
            </h3>
            <ul aria-label="ร้อยละของ อสม. ที่มีอายุ 60 ปีขึ้นไป จำแนกตามหน่วยบริการ" className="space-y-2">
              {getUnitVolunteerAges(volunteers).map((unit) => (
                <ShareRow
                  key={unit.code}
                  name={unit.name}
                  percent={unit.percent}
                  count={
                    unit.knownAge === 0
                      ? 'ไม่ทราบอายุ'
                      : `${formatCount(unit.aged60)} จาก ${formatCount(unit.knownAge)} คน`
                  }
                  columns="xl:grid-cols-[180px_minmax(0,1fr)_170px]"
                />
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
