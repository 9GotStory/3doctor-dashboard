import { describeShare, formatCount, keepWords } from '@/features/overview/format';
import { ListButton } from '@/features/report/list-button';
import type { PersonalVulnerableResponse } from '@/types/api';
import {
  countDependents,
  DEPENDENT_FILTERS,
  DEPENDENTS,
  describeCare,
  describeFewOsk,
  getCareRows,
  SMALLEST_SHARE_BASE,
  type Counts,
  type ListFilters,
} from '../vulnerable';

const ROW = 'sm:grid sm:grid-cols-[190px_minmax(0,1fr)_150px] sm:items-center sm:gap-x-4';

/** What homebound and bedridden people have, each as a share of all of them. */
function CareBars({ counts }: { counts: Counts }) {
  const all = countDependents(counts);
  const hasShares = all >= SMALLEST_SHARE_BASE;
  return (
    <div>
      <ul aria-labelledby="care-bars-heading" className="space-y-3 text-[15px]">
        {getCareRows(counts).map(({ code, name, count }) => (
          <li key={code} className={hasShares ? ROW : 'flex justify-between gap-3'}>
            <span className={hasShares ? 'mr-3 sm:mr-0' : ''}>{keepWords(name)}</span>
            {hasShares && (
              <span
                aria-hidden="true"
                className="order-last my-1 block h-3.5 overflow-hidden rounded-full bg-kram-track sm:order-none sm:my-0"
              >
                <span
                  className="block h-full rounded-full bg-kram-fill"
                  style={{ width: `${(count / all) * 100}%` }}
                />
              </span>
            )}
            <span className="whitespace-nowrap">
              {hasShares && (
                <span className="font-semibold">
                  {keepWords(describeShare((count / all) * 100))}
                </span>
              )}{' '}
              <span className={hasShares ? 'text-kram-soft' : 'font-semibold'}>
                {formatCount(count)} คน
              </span>
            </span>
          </li>
        ))}
      </ul>
      {hasShares && (
        <div aria-hidden="true" className={`mt-1 text-sm text-kram-soft ${ROW}`}>
          <p className="flex justify-between sm:col-start-2">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </p>
        </div>
      )}
    </div>
  );
}

function HomeFact({ homes, children }: { homes: number; children: string }) {
  return (
    <li>
      <span className="block text-[22px] font-semibold leading-snug">{formatCount(homes)} หลัง</span>
      <span className="text-[15px] text-kram-soft">{keepWords(children)}</span>
    </li>
  );
}

/** Who homebound and bedridden people have to look after them. */
export function CareSection({
  data,
  onOpenList,
}: {
  data: PersonalVulnerableResponse;
  onOpenList: (filters: ListFilters) => void;
}) {
  const { district, unitsWithFewOsk } = data;
  const all = countDependents(district);
  return (
    <section aria-labelledby="care-heading">
      <h2 id="care-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords(`${DEPENDENTS}มีผู้ดูแลครบหรือไม่`)}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeCare(data))}</p>
      {all > 0 && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="min-w-0 px-3.5 py-4 sm:px-5">
            <h3 id="care-bars-heading" className="mb-3 text-[17px] font-semibold">
              {keepWords(`${DEPENDENTS} ${formatCount(all)} คนมีสิ่งต่อไปนี้กี่คน`)}
            </h3>
            <CareBars counts={district} />
            <div className="mt-5 flex flex-wrap gap-2">
              {district.dependentsWithoutThreeDoctors > 0 && (
                <ListButton
                  people={district.dependentsWithoutThreeDoctors}
                  who="ผู้ที่ยังมีหมอไม่ครบ 3 คน"
                  onClick={() => onOpenList({ ...DEPENDENT_FILTERS, doctorGap: 'missing_any' })}
                />
              )}
              {district.dependentsAlone > 0 && (
                <ListButton
                  people={district.dependentsAlone}
                  who="ผู้ที่อยู่คนเดียวตามทะเบียน"
                  onClick={() => onOpenList({ ...DEPENDENT_FILTERS, livingAlone: '1' })}
                />
              )}
              <ListButton people={all} who="ทั้งหมด" onClick={() => onOpenList(DEPENDENT_FILTERS)} />
            </div>
          </div>
          <div className="min-w-0 border-t border-kram-rule px-3.5 py-4 sm:px-5 lg:border-l lg:border-t-0">
            <h3 className="mb-3 text-[17px] font-semibold">
              {keepWords(`บ้านของ${DEPENDENTS} ${formatCount(district.dependentHomes)} หลัง`)}
            </h3>
            <ul className="space-y-3">
              <HomeFact homes={district.dependentHomesWithoutOsk}>
                ไม่มีบันทึกว่ามีสมาชิก อสค. อยู่ในบ้าน
              </HomeFact>
              <HomeFact homes={district.dependentHomesWithoutAdult}>
                มีเฉพาะผู้สูงอายุหรือเด็กตามทะเบียน ไม่มีผู้ที่มีอายุ 15 ถึง 59 ปี
              </HomeFact>
              <HomeFact homes={district.dependentHomesWithSeveral}>
                {`มี${DEPENDENTS}ตั้งแต่ 2 คนขึ้นไป`}
              </HomeFact>
            </ul>
            {district.dependentsInHomesWithoutOsk > 0 && (
              <div className="mt-4">
                <ListButton
                  people={district.dependentsInHomesWithoutOsk}
                  who="ผู้ที่อยู่ในบ้านซึ่งไม่มีบันทึกสมาชิก อสค."
                  onClick={() => onOpenList({ ...DEPENDENT_FILTERS, homeWithoutOsk: '1' })}
                />
              </div>
            )}
            <p className="mt-3 text-sm text-kram-soft">
              {keepWords(describeFewOsk(unitsWithFewOsk))}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
