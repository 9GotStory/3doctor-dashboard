import { formatCount, keepWords } from '@/features/overview/format';
import type { PersonalDoctorsResponse } from '@/types/api';
import { describeVolunteerAges, getAgeColumns, getUnitVolunteerAges } from '../doctors';
import { SMALLEST_SHARE_BASE } from '../vulnerable';
import { CountColumns } from './count-columns';
import { ShareRow } from './share-row';

/** How old the อสม. are, of whom the registry gives an age. */
export function VolunteerAgeSection({ data }: { data: PersonalDoctorsResponse }) {
  const { volunteers } = data;
  const units = getUnitVolunteerAges(volunteers);
  const hasAges = volunteers.total > volunteers.unknownAge;
  return (
    <section aria-labelledby="volunteer-age-heading">
      <h2 id="volunteer-age-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('อสม. มีอายุเท่าใด')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeVolunteerAges(data))}</p>
      {hasAges && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
          <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
            <div className="min-w-0">
              <CountColumns
                title="จำนวน อสม. จำแนกตามช่วงอายุ"
                axis="ช่วงอายุ"
                columns={getAgeColumns(volunteers)}
              />
              <p className="mt-2 text-sm text-kram-soft">
                {keepWords('แกนนอนคือช่วงอายุ (ปี) แท่งสีเข้มคืออายุ 60 ปีขึ้นไป')}
              </p>
            </div>
            <div className="min-w-0">
              <h3 className="mb-3 text-[17px] font-semibold">
                {keepWords('ร้อยละของ อสม. ที่มีอายุ 60 ปีขึ้นไป จำแนกตามหน่วยบริการ')}
              </h3>
              <ul aria-label="ร้อยละของ อสม. ที่มีอายุ 60 ปีขึ้นไป จำแนกตามหน่วยบริการ" className="space-y-2">
                {units.map((unit) => (
                  <ShareRow
                    key={unit.code}
                    name={unit.name}
                    percent={unit.percent}
                    count={
                      unit.knownAge === 0
                        ? 'ไม่ทราบอายุ'
                        : `${formatCount(unit.aged60)} จาก ${formatCount(unit.knownAge)} คน`
                    }
                    columns="xl:grid-cols-[180px_minmax(0,1fr)_190px]"
                  />
                ))}
              </ul>
              {units.some((unit) => unit.percent === null && unit.knownAge > 0) && (
                <p className="mt-3 text-sm text-kram-soft">
                  {keepWords(
                    `แถวที่ทราบอายุของ อสม. ไม่ถึง ${SMALLEST_SHARE_BASE} คนแสดงเฉพาะจำนวน เพราะ อสม. เพียงคนเดียวทำให้ร้อยละเปลี่ยนไปมาก`,
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      {volunteers.total > 0 && (
        <p className="mt-2 max-w-[110ch] text-sm text-kram-soft">
          {keepWords(
            `อายุของ อสม. ได้จากการจับคู่คำนำหน้า ชื่อ และนามสกุลของหมอคนที่ 1 กับประชากรในตำบลเดียวกัน เพราะระบบต้นทางไม่ได้ส่งวันเกิดของ อสม. มาโดยตรง${
              volunteers.unknownAge > 0
                ? ` ไม่ทราบอายุของ อสม. ${formatCount(volunteers.unknownAge)} คน เนื่องจากไม่พบชื่อที่ตรงกัน พบผู้ที่ชื่อตรงกันแต่อายุต่างกัน หรือไม่มีปีเกิดที่ใช้ได้ จึงไม่นับในสัดส่วน`
                : ''
            }`,
          )}
        </p>
      )}
    </section>
  );
}
