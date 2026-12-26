import { VOLUNTEER_LOADS } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import { ChoiceButtons } from '@/features/report/unit-picking';
import type { PersonalDoctorsResponse } from '@/types/api';
import { getHalf, getHouseholdHistogram, getPeopleHistogram } from '../doctors';
import type { VolunteerView } from '../view';
import type { ListFilters } from '../vulnerable';
import { COLUMN_COLORS } from './chart-colors';
import { ChartKey } from './chart-key';
import { CountColumns } from './count-columns';
import { VolunteerList } from './volunteer-list';

/** What the darker columns are, and the most that half of the อสม. have. */
function LoadKey({
  volunteers,
  load,
  median,
  counter,
}: {
  volunteers: PersonalDoctorsResponse['volunteers'];
  load: 'people30' | 'households15';
  median: number | null;
  counter: string;
}) {
  const half = getHalf(median, volunteers);
  return (
    <ChartKey
      items={[
        {
          name: `ดูแล ${VOLUNTEER_LOADS[load].from} ${counter}ขึ้นไป (อสม. ${formatCount(volunteers.withLoad[load])} คน)`,
          color: COLUMN_COLORS.marked,
        },
      ]}
    >
      {half !== null && keepWords(`อย่างน้อยครึ่งหนึ่งดูแลไม่เกิน ${formatCount(half)} ${counter}`)}
    </ChartKey>
  );
}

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
  const all = `อสม. ${formatCount(volunteers.total)} คน`;
  return (
    <section aria-labelledby="volunteer-load-heading">
      <h2 id="volunteer-load-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ประชากรในความดูแลของ อสม.')}
      </h2>
      {volunteers.total === 0 ? (
        <p className="mt-1">{keepWords('ทะเบียนไม่มีชื่อหมอคนที่ 1 (อสม.)')}</p>
      ) : (
        <>
          <div className="my-3">
            <ChoiceButtons
              label="มุมมองของ อสม."
              options={[
                ['chart', 'ภาพรวม'],
                ['list', 'รายชื่อ อสม.'],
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
            <div className="grid gap-x-8 gap-y-6 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5 lg:grid-cols-2">
              <CountColumns
                title={`${all} จำแนกตามจำนวนประชากรที่ดูแล`}
                caption="จำนวนประชากรในทะเบียนที่ อสม. หนึ่งคนดูแล"
                axis="ประชากรที่ดูแล"
                columns={getPeopleHistogram(volunteers)}
              >
                <LoadKey
                  volunteers={volunteers}
                  load="people30"
                  median={volunteers.medianPeople}
                  counter="คน"
                />
              </CountColumns>
              <CountColumns
                title={`${all} จำแนกตามจำนวนหลังคาเรือนที่ดูแล`}
                caption="จำนวนหลังคาเรือนในทะเบียนที่ อสม. หนึ่งคนดูแล"
                axis="หลังคาเรือนที่ดูแล"
                columns={getHouseholdHistogram(volunteers)}
              >
                <LoadKey
                  volunteers={volunteers}
                  load="households15"
                  median={volunteers.medianHouseholds}
                  counter="หลังคาเรือน"
                />
              </CountColumns>
            </div>
          )}
        </>
      )}
    </section>
  );
}
