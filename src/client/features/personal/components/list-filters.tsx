import { useRef, type RefObject } from 'react';
import {
  AGED60_WITHOUT_GROUP_FILTER,
  HOMEBOUND_OR_BEDRIDDEN_FILTER,
  PERSONAL_DISEASE_LABELS,
  UNASSIGNED_HOSPCODE_FILTER,
} from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import { BUTTON, Choice, FILTER_FRAME, FILTER_GRID, SearchBox } from '@/features/report/list-parts';
import { areInManyTambons, getVillageCode } from '@/features/report/villages';
import { formatUnitName } from '@/lib/unit';
import type { PersonalSummaryResponse } from '@/types/api';
import { countHiddenFilters, NO_FILTERS, OSK_MEMBER, type PersonalFilters } from '../view';
import { canFilterVillage, nameVillage, NO_UNIT_NAME, type ListFilters } from '../vulnerable';
import { UnitChoice } from './unit-choice';

type Option = readonly [value: string, name: string];

const AGE_BANDS: readonly Option[] = [
  ['0-14', 'ต่ำกว่า 15 ปี'],
  ['15-59', '15 ถึง 59 ปี'],
  ['60-up', '60 ปีขึ้นไป'],
  ['60-64', '60 ถึง 64 ปี'],
  ['65-79', '65 ถึง 79 ปี'],
  ['80-up', '80 ปีขึ้นไป'],
];

const GROUPS: readonly Option[] = [
  [HOMEBOUND_OR_BEDRIDDEN_FILTER, 'ติดบ้านหรือติดเตียง'],
  ['กลุ่มติดเตียง', 'ติดเตียง'],
  ['กลุ่มติดบ้าน', 'ติดบ้าน'],
  ['กลุ่มติดสังคม', 'ติดสังคม'],
  [AGED60_WITHOUT_GROUP_FILTER, 'อายุ 60 ปีขึ้นไปที่ยังไม่ได้จัดกลุ่ม'],
  ['ไม่ระบุ / ไม่ใช่ผู้สูงอายุ', 'ไม่ระบุหรือไม่ใช่ผู้สูงอายุ'],
];

const DOCTOR_GAPS: readonly Option[] = [
  ['missing_any', 'มีหมอไม่ครบ 3 คน'],
  ['missing_doctor1', 'ยังไม่มีหมอคนที่ 1 (อสม.)'],
  ['missing_doctor2', 'ยังไม่มีหมอคนที่ 2 (รพ.สต.)'],
  ['missing_doctor3', 'ยังไม่มีหมอคนที่ 3 (รพ.)'],
];

const DETAIL_STATES: readonly Option[] = [
  ['synced', 'ดึงรายละเอียดแล้ว'],
  ['pending', 'รอดึงรายละเอียด'],
];

const ACTIVE_STATES: readonly Option[] = [
  ['inactive', 'ผู้ที่ไม่พบในระบบ 3 หมอแล้ว'],
  ['all', 'ทั้งผู้ที่พบและไม่พบ'],
];

/** One filter. A value of the URL that is not on the menu stays in sight. */
function FilterChoice({
  label,
  value,
  all,
  allValue = '',
  options,
  onChange,
}: {
  label: string;
  value: string;
  /** The first choice, which filters nothing. */
  all: string;
  allValue?: string;
  options: readonly Option[];
  onChange: (value: string) => void;
}) {
  const isKnown = value === allValue || options.some(([key]) => key === value);
  return (
    <Choice label={label} value={value} onChange={onChange}>
      <option value={allValue}>{all}</option>
      {!isKnown && <option value={value}>{value}</option>}
      {options.map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </Choice>
  );
}

function CheckBox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-10 items-center gap-2 text-[15px]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4.5 flex-none accent-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
      />
      {keepWords(label)}
    </label>
  );
}

/** The villages of the chosen unit. A village of a link shows also without a unit. */
function VillageChoice({
  summary,
  filters: { hospcode, tambon, village },
  onChange,
}: {
  summary: PersonalSummaryResponse | undefined;
  filters: PersonalFilters;
  onChange: (village: string) => void;
}) {
  const all = (summary?.villages ?? []).filter(canFilterVillage);
  const unitKey = hospcode === UNASSIGNED_HOSPCODE_FILTER ? '' : hospcode;
  const own = all.filter(
    (v) => hospcode !== '' && v.unitKey === unitKey && (tambon === '' || v.tambon === tambon),
  );
  const inManyTambons = areInManyTambons(own);
  const linked = all.find((v) => getVillageCode(v) === village);
  const [linkedTambon = '', linkedNo = ''] = village.split('|');
  return (
    <Choice
      label="หมู่บ้าน"
      value={village}
      disabled={hospcode === '' && village === ''}
      onChange={onChange}
    >
      <option value="">
        {hospcode === '' && village === '' ? 'โปรดเลือกหน่วยบริการก่อน' : 'ทุกหมู่บ้าน'}
      </option>
      {village !== '' && !own.some((v) => getVillageCode(v) === village) && (
        <option value={village}>
          {linked ? nameVillage(linked, true) : `หมู่ที่ ${linkedNo} ต.${linkedTambon}`}
        </option>
      )}
      {own.map((v) => (
        <option key={getVillageCode(v)} value={getVillageCode(v)}>
          {nameVillage(v, inManyTambons)}
        </option>
      ))}
    </Choice>
  );
}

/** Every filter of the list: the ones of daily use in view, the others behind a button. */
export function ListFilterForm({
  filters,
  summary,
  unitRef,
  searchText,
  onSearchTextChange,
  onChange,
  onSearch,
}: {
  filters: PersonalFilters;
  summary: PersonalSummaryResponse | undefined;
  unitRef: RefObject<HTMLSelectElement | null>;
  searchText: string;
  onSearchTextChange: (text: string) => void;
  onChange: (change: ListFilters) => void;
  onSearch: (text: string) => void;
}) {
  const moreRef = useRef<HTMLElement>(null);
  const hidden = countHiddenFilters(filters);
  const toFlag = (checked: boolean) => (checked ? '1' : '');
  const toOptions = (buckets: PersonalSummaryResponse['statuses'] | undefined) =>
    (buckets ?? []).map(({ value }): Option => [value, value]);

  return (
    <div className={FILTER_FRAME}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <form
          role="search"
          aria-label="ค้นหาในรายชื่อ"
          className="flex items-end gap-2 sm:col-span-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(searchText.trim());
          }}
        >
          <div className="min-w-0 flex-1">
            <SearchBox
              placeholder="ชื่อ นามสกุล เลขประจำตัวประชาชน 13 หลัก หรือชื่อหมอ"
              value={searchText}
              onChange={onSearchTextChange}
            />
          </div>
          <button type="submit" className={BUTTON}>
            ค้นหา
          </button>
        </form>
        <UnitChoice
          selectRef={unitRef}
          units={[
            ...(summary?.hospcodes ?? []).map((unit) => ({
              code: unit.hospcode,
              name: formatUnitName(unit.unitName),
            })),
            ...(summary && summary.unassignedHospcodeCount > 0
              ? [{ code: UNASSIGNED_HOSPCODE_FILTER, name: NO_UNIT_NAME }]
              : []),
          ]}
          value={filters.hospcode}
          onChange={(hospcode) => onChange({ hospcode, village: '' })}
        />
        <FilterChoice
          label="ตำบล"
          value={filters.tambon}
          all="ทุกตำบล"
          options={(summary?.tambons ?? []).map(({ value }) => [value, `ต.${value}`])}
          onChange={(tambon) =>
            onChange({
              tambon,
              // Nobody lives in a village of another tambon
              ...(tambon !== '' && !filters.village.startsWith(`${tambon}|`) && { village: '' }),
            })
          }
        />
        <VillageChoice
          summary={summary}
          filters={filters}
          onChange={(village) => {
            // Without a unit, a menu that has let go of its village can no longer be used
            if (village === '' && filters.hospcode === '') unitRef.current?.focus();
            onChange({ village });
          }}
        />
        <FilterChoice
          label="ช่วงอายุ"
          value={filters.ageBand}
          all="ทุกช่วงอายุ"
          options={AGE_BANDS}
          onChange={(ageBand) => onChange({ ageBand })}
        />
        <FilterChoice
          label="กลุ่มของผู้สูงอายุ"
          value={filters.elderlyGroup}
          all="ทุกกลุ่ม"
          options={GROUPS}
          onChange={(elderlyGroup) => onChange({ elderlyGroup })}
        />
        <FilterChoice
          label="3 หมอ"
          value={filters.doctorGap}
          all="ทั้งหมด"
          options={DOCTOR_GAPS}
          onChange={(doctorGap) =>
            onChange({ doctorGap: doctorGap as PersonalFilters['doctorGap'] })
          }
        />
      </div>
      <fieldset className="mt-3 flex flex-wrap gap-x-5">
        <legend className="sr-only">แสดงเฉพาะผู้ที่ตรงกับทุกข้อที่เลือก</legend>
        <CheckBox
          label="อยู่คนเดียวตามทะเบียน"
          checked={filters.livingAlone !== ''}
          onChange={(checked) => onChange({ livingAlone: toFlag(checked) })}
        />
        <CheckBox
          label="เป็นสมาชิก อสค."
          checked={filters.oskStatus === OSK_MEMBER}
          onChange={(checked) => onChange({ oskStatus: checked ? OSK_MEMBER : '' })}
        />
        <CheckBox
          label="ไม่มีเบอร์โทรศัพท์ที่ใช้ได้"
          checked={filters.noPhone !== ''}
          onChange={(checked) => onChange({ noPhone: toFlag(checked) })}
        />
        <CheckBox
          label="ไม่มีรหัสหน่วยบริการในทะเบียน"
          checked={filters.noHospcode !== ''}
          onChange={(checked) => onChange({ noHospcode: toFlag(checked) })}
        />
      </fieldset>
      <details className="mt-2 border-t border-kram-rule pt-1">
        <summary
          ref={moreRef}
          className="min-h-11 cursor-pointer py-2.5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
        >
          ตัวกรองเพิ่มเติม
          {hidden > 0 && ` (ใช้อยู่ ${formatCount(hidden)} ข้อ)`}
        </summary>
        <div className={`${FILTER_GRID} pt-2`}>
          <FilterChoice
            label="โรคประจำตัวที่บันทึกไว้"
            value={filters.disease}
            all="ไม่กำหนด"
            options={PERSONAL_DISEASE_LABELS.map((label) => [label, label])}
            onChange={(disease) => onChange({ disease })}
          />
          <FilterChoice
            label="สถานะ อสค."
            value={filters.oskStatus}
            all="ทุกสถานะ"
            options={toOptions(summary?.oskStatuses)}
            onChange={(oskStatus) => onChange({ oskStatus })}
          />
          <FilterChoice
            label="สถานะในระบบ 3 หมอ"
            value={filters.status}
            all="ทุกสถานะ"
            options={toOptions(summary?.statuses)}
            onChange={(status) => onChange({ status })}
          />
          <FilterChoice
            label="การดึงรายละเอียด"
            value={filters.detailState}
            all="ทั้งหมด"
            allValue={NO_FILTERS.detailState}
            options={DETAIL_STATES}
            onChange={(detailState) =>
              onChange({ detailState: detailState as PersonalFilters['detailState'] })
            }
          />
          <FilterChoice
            label="การพบในระบบ 3 หมอ"
            value={filters.activeState}
            all="ผู้ที่พบในระบบ 3 หมอ"
            allValue={NO_FILTERS.activeState}
            options={ACTIVE_STATES}
            onChange={(activeState) =>
              onChange({ activeState: activeState as PersonalFilters['activeState'] })
            }
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <CheckBox
            label="อยู่ในบ้านที่มีผู้ติดบ้านหรือติดเตียงแต่ไม่มีบันทึกสมาชิก อสค."
            checked={filters.homeWithoutOsk !== ''}
            onChange={(checked) => onChange({ homeWithoutOsk: toFlag(checked) })}
          />
          {/* Only a figure can choose an อสม.: the URL holds a key without a name */}
          {filters.volunteer !== '' && (
            <CheckBox
              label="อยู่ในความดูแลของ อสม. คนที่เลือก"
              checked
              onChange={() => {
                moreRef.current?.focus();
                onChange({ volunteer: '' });
              }}
            />
          )}
        </div>
      </details>
    </div>
  );
}
