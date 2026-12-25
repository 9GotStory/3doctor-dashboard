import { api, type AreaParams } from '@/lib/api';
import { downloadExcel, formatLocalDate } from '@/lib/excel';

interface Area extends AreaParams {
  budgetYear: string;
}

/** Of one service unit; an empty code stands for the people whose unit is unknown. */
interface Sheet {
  unitCode: string;
  village?: string;
  screenerHash?: string;
}

async function readSheet(area: Area, { unitCode, ...sheet }: Sheet) {
  const records: Record<string, unknown>[] = [];
  let page = 1;
  let pages = 1;
  while (page <= pages) {
    const answer = await api.getElderlyWait({
      ...area,
      ...(unitCode && { units: [unitCode] }),
      ...sheet,
      page,
    });
    records.push(...answer.records);
    pages = answer.pages;
    page += 1;
  }
  // The API has no filter for people without a unit
  return unitCode ? records : records.filter((record) => !record.unit_code);
}

/** `name` comes before the fiscal year and the day in the name of the file. */
export async function saveExcel(
  rows: Record<string, unknown>[],
  { name, sheet, budgetYear }: { name: string; sheet: string; budgetYear: string },
): Promise<void> {
  if (rows.length === 0) throw new Error('ไม่พบรายชื่อสำหรับจัดทำไฟล์');
  await downloadExcel(rows, `${name}_${budgetYear}_${formatLocalDate()}.xlsx`, sheet);
}

export async function downloadVolunteerSheet(
  area: Area,
  { unitCode, screenerHash }: { unitCode: string; screenerHash: string },
): Promise<void> {
  await saveExcel(await readSheet(area, { unitCode, screenerHash }), {
    name: 'elderly_wait_osm',
    sheet: 'ใบงาน อสม',
    budgetYear: area.budgetYear,
  });
}

export async function downloadVillageSheet(
  area: Area,
  { unitCode, tambon, villageNo }: { unitCode: string; tambon: string; villageNo: number },
): Promise<void> {
  await saveExcel(await readSheet(area, { unitCode, village: `${tambon}|${villageNo}` }), {
    name: `elderly_wait_village_m${villageNo}`,
    sheet: `หมู่${villageNo}`,
    budgetYear: area.budgetYear,
  });
}
