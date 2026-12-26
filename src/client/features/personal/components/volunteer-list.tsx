import { useQuery } from '@tanstack/react-query';
import { VOLUNTEER_LOAD_KEYS } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import {
  BUTTON,
  Choice,
  LIST_FRAME,
  ListTable,
  Pager,
  RowTitle,
  type Column,
} from '@/features/report/list-parts';
import { ReportError } from '@/features/report/report-states';
import type { PersonalDoctorsResponse, PersonalVolunteersResponse } from '@/types/api';
import { LOAD_NAMES } from '../doctors';
import { personalVolunteersQueryOptions } from '../queries';
import type { VolunteerView } from '../view';
import { COUNTED, getUnitName, type ListFilters } from '../vulnerable';
import { UnitChoice } from './unit-choice';

type Volunteer = PersonalVolunteersResponse['records'][number];

const nameUnit = ({ unitKey, unitLabel }: Volunteer) =>
  getUnitName({ label: unitLabel, isUnassigned: unitKey === '' });

/** The village with most of their people, and how many others there are. */
function Villages({ volunteer: { villages, tambon } }: { volunteer: Volunteer }) {
  const [first, ...others] = villages;
  return (
    <>
      {first && first.villageNo > 0
        ? `หมู่ที่ ${first.villageNo} ${first.villageName}`.trim()
        : 'ไม่ระบุหมู่'}{' '}
      <span className="inline-block">{tambon ? `ต.${tambon}` : 'ไม่ระบุตำบล'}</span>
      {others.length > 0 && (
        <span className="block text-sm text-kram-soft">
          {keepWords(`และหมู่บ้านอื่นอีก ${formatCount(others.length)} แห่ง`)}
        </span>
      )}
    </>
  );
}

/** The อสม. by name, those with the most people first, each with the list of their people. */
export function VolunteerList({
  volunteers: { units },
  view,
  onChange,
  onOpenList,
}: {
  volunteers: PersonalDoctorsResponse['volunteers'];
  view: VolunteerView;
  onChange: (change: Partial<VolunteerView>) => void;
  onOpenList: (filters: ListFilters) => void;
}) {
  const { volunteerUnit, load } = view;
  const isKnownLoad = load === '' || VOLUNTEER_LOAD_KEYS.some((key) => key === load);
  const { data, error, isPlaceholderData, refetch } = useQuery(
    personalVolunteersQueryOptions(view),
  );
  const isEmpty = data !== undefined && data.total === 0;

  const columns: readonly [Column<Volunteer>, ...Column<Volunteer>[]] = [
    {
      name: 'อสม. และหน่วยบริการ',
      cell: (row) => <RowTitle name={row.name} note={nameUnit(row)} />,
    },
    { name: 'หมู่บ้าน', cell: (row) => <Villages volunteer={row} /> },
    {
      name: 'อายุ (ปี)',
      isNumber: true,
      cell: (row) => (
        <span className="whitespace-nowrap">
          {row.age === null ? 'ไม่ทราบอายุ' : formatCount(row.age)}
        </span>
      ),
    },
    { name: 'ประชากรในทะเบียนที่ดูแล (คน)', isNumber: true, cell: (row) => formatCount(row.people) },
    { name: 'หลังคาเรือน', isNumber: true, cell: (row) => formatCount(row.households) },
    { name: 'อายุ 60 ปีขึ้นไป (คน)', isNumber: true, cell: (row) => formatCount(row.aged60) },
    { name: 'ติดบ้านหรือติดเตียง (คน)', isNumber: true, cell: (row) => formatCount(row.dependents) },
    {
      name: 'อยู่คนเดียวตามทะเบียน (คน)',
      isNumber: true,
      cell: (row) => formatCount(row.livingAlone),
    },
    {
      name: 'รายชื่อ',
      isPlain: true,
      cell: (row) => (
        <button
          type="button"
          className={BUTTON}
          // The key says nothing about who it is: a name never enters the URL (ADR-0021)
          onClick={() => onOpenList({ ...COUNTED, volunteer: row.key })}
        >
          ดูรายชื่อ{' '}
          <span className="sr-only">
            ประชากรที่ {row.name} {nameUnit(row)} ดูแล
          </span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,16rem)_minmax(0,26rem)]">
        <UnitChoice
          units={units
            .filter((row) => row.volunteers > 0)
            .map((row) => ({ code: row.key, name: getUnitName(row) }))}
          value={volunteerUnit}
          onChange={(code) => onChange({ volunteerUnit: code, volunteerPage: 1 })}
        />
        <Choice
          label="แสดง"
          value={load}
          onChange={(value) => onChange({ load: value, volunteerPage: 1 })}
        >
          <option value="">อสม. ทุกคน</option>
          {!isKnownLoad && <option value={load}>เงื่อนไขที่ระบบไม่รู้จัก</option>}
          {VOLUNTEER_LOAD_KEYS.map((key) => (
            <option key={key} value={key}>
              อสม. ที่{LOAD_NAMES[key]}
            </option>
          ))}
        </Choice>
      </div>
      {data ? (
        <>
          <p aria-live="polite" className="text-[17px]">
            {isPlaceholderData ? (
              'กำลังโหลดรายชื่อ อสม.…'
            ) : (
              <>
                พบ อสม. <b className="font-semibold">{formatCount(data.total)}</b> คน
                {data.total > 1 && ' เรียงจากผู้ที่ดูแลประชากรมากที่สุด'}
              </>
            )}
          </p>
          <div
            aria-busy={isPlaceholderData}
            className={`${LIST_FRAME} ${isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {isEmpty ? (
              <p className="px-4 py-10 text-center text-kram-soft">
                {keepWords('ไม่พบ อสม. ที่ตรงกับเงื่อนไข โปรดเลือกหน่วยบริการหรือเงื่อนไขอื่น')}
              </p>
            ) : (
              <ListTable
                caption="รายชื่อ อสม. และจำนวนประชากรในทะเบียนที่ดูแล"
                columns={columns}
                rows={data.records}
                getKey={(row) => row.key}
              />
            )}
            <Pager
              page={data.page}
              pages={data.pages}
              isLoading={isPlaceholderData}
              onChange={(volunteerPage) => onChange({ volunteerPage })}
            />
          </div>
        </>
      ) : error ? (
        <ReportError
          message={
            isKnownLoad ? error.message : 'ลิงก์นี้มีเงื่อนไขที่ระบบไม่รู้จัก โปรดเลือกเงื่อนไขใหม่ในช่อง “แสดง”'
          }
          onRetry={refetch}
        />
      ) : (
        <p role="status" className="py-8 text-center text-kram-soft">
          กำลังโหลดรายชื่อ อสม.…
        </p>
      )}
    </div>
  );
}
