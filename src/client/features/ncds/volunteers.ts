import {
  getNcdsStage,
  getNextNcdsItem,
  readCitizensScreened,
  readNcdsItems,
  type NcdsStage,
} from '@shared/index';
import { formatCount } from '@/features/overview/format';
import { NCDS_ITEM_LABELS } from '@/features/overview/roster';
import { formatUnitName } from '@/lib/unit';
import { getStageText } from './progress';
import type { NcdsRecord } from './types';

/** One อสม. as the list shows them. */
export interface VolunteerRow {
  record: NcdsRecord;
  /** With the prefix, as the worker returned it: masking is decided there, never here. */
  name: string;
  unitCode: string;
  unitName: string;
  stage: NcdsStage;
  items: boolean[];
  /** `null` = the status states no head count. */
  citizens: number | null;
  /** งานที่ควรทำต่อ; `null` when all six items are done. */
  nextItem: string | null;
  searchText: string;
}

export interface VolunteerFilters {
  search: string;
  unitCode: string | null;
  stage: NcdsStage | null;
}

const NO_FILTERS: VolunteerFilters = { search: '', unitCode: null, stage: null };

/** Spaces vary in the source, between the prefix and the name and inside the name. */
const toSearchText = (text: string) => text.toLowerCase().replace(/\s+/g, '');

const text = (value: unknown) => String(value ?? '').trim();

/** Rows sorted by unit, then by name without its prefix. Those without a unit come last. */
export function buildVolunteerRows(records: readonly NcdsRecord[]): VolunteerRow[] {
  const thai = new Intl.Collator('th');
  return records
    .map((record) => {
      const items = readNcdsItems(record);
      const next = getNextNcdsItem(items);
      const unit = text(record['สังกัดหน่วยบริการ']);
      const unitCode = text(record.unit_code);
      const name = `${text(record['คำนำหน้า'])}${text(record['ชื่อ-นามสกุล'])}`;
      const unitName = unitCode ? formatUnitName(unit || unitCode) : 'ยังไม่ระบุหน่วยบริการ';
      return {
        record,
        name,
        unitCode,
        unitName,
        stage: getNcdsStage(items),
        items,
        citizens: readCitizensScreened(record),
        nextItem: next === null ? null : (NCDS_ITEM_LABELS[next] ?? null),
        searchText: [name, unitName, unit, text(record['ตำบล'])].map(toSearchText).join('|'),
      };
    })
    .toSorted(
      (a, b) =>
        Number(!a.unitCode) - Number(!b.unitCode) ||
        thai.compare(a.unitName, b.unitName) ||
        thai.compare(text(a.record['ชื่อ-นามสกุล']), text(b.record['ชื่อ-นามสกุล'])),
    );
}

export function filterVolunteers(
  rows: readonly VolunteerRow[],
  { search, unitCode, stage }: VolunteerFilters,
): VolunteerRow[] {
  const query = toSearchText(search);
  return rows.filter(
    (row) =>
      (!unitCode || row.unitCode === unitCode) &&
      (!stage || row.stage === stage) &&
      row.searchText.includes(query),
  );
}

/** What the list shows, in one line. */
export function describeResult(
  count: number,
  { search, stage }: VolunteerFilters,
  unitName: string | null,
  isRunning: boolean,
): string {
  return [
    `พบ อสม. ${formatCount(count)} คน`,
    ...(unitName ? [`ของ ${unitName}`] : []),
    ...(stage ? [`ที่อยู่ในขั้น “${getStageText(isRunning)[stage].name}”`] : []),
    ...(search.trim() ? [`${stage ? 'และ' : 'ที่'}ตรงกับคำค้น “${search.trim()}”`] : []),
  ].join(' ');
}

export interface FilterSuggestion {
  label: string;
  filters: VolunteerFilters;
}

/** For an empty list: each single filter whose removal finds someone, else a full reset. */
export function suggestFilters(
  rows: readonly VolunteerRow[],
  filters: VolunteerFilters,
): FilterSuggestion[] {
  const removals: Array<[string, Partial<VolunteerFilters>]> = [
    ...(filters.search.trim() ? [['ลบคำค้น', { search: '' }] as [string, { search: string }]] : []),
    ...(filters.unitCode
      ? [['ดูทุกหน่วยบริการ', { unitCode: null }] as [string, { unitCode: null }]]
      : []),
    ...(filters.stage ? [['ดูทุกขั้นของงาน', { stage: null }] as [string, { stage: null }]] : []),
  ];
  const found = removals.flatMap(([action, change]) => {
    const next = { ...filters, ...change };
    const count = filterVolunteers(rows, next).length;
    return count > 0 ? [{ label: `${action} จะพบ ${formatCount(count)} คน`, filters: next }] : [];
  });
  return found.length > 0 ? found : [{ label: 'ล้างตัวกรองทั้งหมด', filters: NO_FILTERS }];
}
