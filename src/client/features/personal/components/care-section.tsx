import { formatCount, formatShare, keepWords } from '@/features/overview/format';
import { BUTTON } from '@/features/report/list-parts';
import type { PersonalVulnerableResponse } from '@/types/api';
import {
  countDependents,
  DEPENDENT_FILTERS,
  DEPENDENTS,
  getCareRows,
  MEASURES,
  SMALLEST_SHARE_BASE,
  type Counts,
  type ListFilters,
} from '../vulnerable';
import { Fact } from './fact';
import { PeopleButton } from './people-button';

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
              <span className="font-semibold">{formatCount(count)} คน</span>
              {hasShares && (
                <span className="text-kram-soft"> {formatShare((count / all) * 100)}</span>
              )}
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

/** Who homebound and bedridden people have to look after them. */
export function CareSection({
  district,
  onOpenList,
}: {
  district: PersonalVulnerableResponse['district'];
  onOpenList: (filters: ListFilters) => void;
}) {
  const all = countDependents(district);
  const { dependentHomes } = district;
  return (
    <section aria-labelledby="care-heading">
      <h2 id="care-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords(`การดูแล${DEPENDENTS}`)}
      </h2>
      {all === 0 ? (
        <p className="mt-1">{keepWords(`ไม่พบ${DEPENDENTS}ในทะเบียน`)}</p>
      ) : (
        <div
          className={`mt-4 rounded-xl border border-kram-rule bg-white ${dependentHomes > 0 ? 'lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]' : ''}`}
        >
          <div className="min-w-0 px-3.5 py-4 sm:px-5">
            <h3 id="care-bars-heading" className="mb-3 text-[17px] font-semibold">
              {keepWords(`${DEPENDENTS} ${formatCount(all)} คน`)}
            </h3>
            <CareBars counts={district} />
            <div className="mt-5 flex flex-wrap gap-2">
              {district.dependentsWithoutThreeDoctors > 0 && (
                <PeopleButton
                  people={district.dependentsWithoutThreeDoctors}
                  label="หมอไม่ครบ 3 คน"
                  who={MEASURES.incomplete.who}
                  onClick={() => onOpenList(MEASURES.incomplete.filters)}
                />
              )}
              {district.dependentsAlone > 0 && (
                <PeopleButton
                  people={district.dependentsAlone}
                  label="อยู่คนเดียวตามทะเบียน"
                  who={`${DEPENDENTS}ซึ่งอยู่คนเดียวตามทะเบียน`}
                  onClick={() => onOpenList({ ...DEPENDENT_FILTERS, livingAlone: '1' })}
                />
              )}
              <button
                type="button"
                aria-label={`ดูรายชื่อทั้งหมด ${DEPENDENTS} ${formatCount(all)} คน`}
                className={BUTTON}
                onClick={() => onOpenList(DEPENDENT_FILTERS)}
              >
                ดูรายชื่อทั้งหมด
              </button>
            </div>
          </div>
          {dependentHomes > 0 && (
            <div className="min-w-0 border-t border-kram-rule px-3.5 py-4 sm:px-5 lg:border-l lg:border-t-0">
              <h3 className="mb-3 text-[17px] font-semibold">
                {keepWords(`บ้านที่อยู่อาศัย ${formatCount(dependentHomes)} หลัง`)}
              </h3>
              <ul className="space-y-3">
                <Fact count={district.dependentHomesWithoutOsk} unit="หลัง">
                  ไม่มีบันทึกสมาชิก อสค.
                </Fact>
                <Fact count={district.dependentHomesWithoutAdult} unit="หลัง">
                  มีเฉพาะผู้สูงอายุหรือเด็ก
                </Fact>
                <Fact count={district.dependentHomesWithSeveral} unit="หลัง">
                  {`มี${DEPENDENTS} 2 คนขึ้นไป`}
                </Fact>
              </ul>
              {district.dependentsInHomesWithoutOsk > 0 && (
                <div className="mt-4">
                  <PeopleButton
                    people={district.dependentsInHomesWithoutOsk}
                    label="ดูรายชื่อในบ้านที่ไม่มี อสค."
                    who={MEASURES.noOsk.who.trimEnd()}
                    onClick={() => onOpenList(MEASURES.noOsk.filters)}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
