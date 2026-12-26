import { VOLUNTEER_LOADS } from '@shared/index';
import { keepWords } from '@/features/overview/format';
import { ChoiceButtons } from '@/features/report/unit-picking';
import type { PersonalDoctorsResponse } from '@/types/api';
import { describeLoads, getHouseholdHistogram, getPeopleHistogram } from '../doctors';
import type { VolunteerView } from '../view';
import type { ListFilters } from '../vulnerable';
import { CountColumns } from './count-columns';
import { VolunteerList } from './volunteer-list';

const NO_STANDARD =
  'ข้อมูลนี้ไม่มีเกณฑ์กำหนดว่า อสม. หนึ่งคนควรดูแลกี่คน จึงแสดงเพื่อเปรียบเทียบเท่านั้น ไม่ได้ใช้ประเมิน อสม.';

/** How many people and households the อสม. look after: all of them, or each by name. */
export function VolunteerLoadSection({
  volunteers,
  view,
  onChange,
  onOpenList,
}: {
  volunteers: PersonalDoctorsResponse['volunteers'];
  /** Lives in the page URL (ADR-0014). */
  view: VolunteerView;
  onChange: (change: Partial<VolunteerView>) => void;
  onOpenList: (filters: ListFilters) => void;
}) {
  return (
    <section aria-labelledby="volunteer-load-heading">
      <h2 id="volunteer-load-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('อสม. แต่ละคนดูแลประชากรกี่คน')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeLoads(volunteers))}</p>
      {volunteers.total > 0 && (
        <>
          <div className="my-3">
            <ChoiceButtons
              label="มุมมองของ อสม."
              options={[
                ['chart', 'การกระจายของทั้งอำเภอ'],
                ['list', 'ระบุตัว อสม.'],
              ]}
              value={view.show}
              onChange={(show) => onChange({ show })}
            />
          </div>
          {view.show === 'list' ? (
            <VolunteerList
              volunteers={volunteers}
              view={view}
              onChange={onChange}
              onOpenList={onOpenList}
            />
          ) : (
            <div className="rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
              <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
                <CountColumns
                  title="จำนวนประชากรในทะเบียนที่ อสม. หนึ่งคนดูแล"
                  axis="ประชากรที่ดูแล"
                  columns={getPeopleHistogram(volunteers)}
                />
                <CountColumns
                  title="จำนวนหลังคาเรือนในทะเบียนที่ อสม. หนึ่งคนดูแล"
                  axis="หลังคาเรือนที่ดูแล"
                  columns={getHouseholdHistogram(volunteers)}
                />
              </div>
              <p className="mt-3 max-w-[110ch] text-sm text-kram-soft">
                {keepWords(
                  `ความสูงของแท่งและตัวเลขบนแท่งคือจำนวน อสม. (คน) แท่งสีเข้มคือ อสม. ที่ดูแลตั้งแต่ ${VOLUNTEER_LOADS.people30.from} คนขึ้นไป หรือตั้งแต่ ${VOLUNTEER_LOADS.households15.from} หลังคาเรือนขึ้นไป หลังคาเรือนนับจากบ้านเลขที่และหมู่ที่ไม่ซ้ำกันในทะเบียน`,
                )}
              </p>
            </div>
          )}
          <p className="mt-2 max-w-[90ch] text-sm text-kram-soft">{keepWords(NO_STANDARD)}</p>
        </>
      )}
    </section>
  );
}
