import type { DatasetModuleKey } from '@shared/index';
import { env } from 'cloudflare:workers';

/** Synthetic rows for the tests of the elderly endpoints. */

let row = 0;

const LABELS: Record<string, string> = { R: 'เสี่ยง', N: 'ปกติ' };

/**
 * `risks`: how many dimensions are at risk, from the first one on, or one letter per dimension:
 * R at risk, N normal, anything else a value that the source does not use today. `source` is the row
 * of the file, which rows stored before #182 do not have.
 */
export const screened = (
  year: string,
  unitCode: string,
  tambon: string,
  name: string,
  birthYear: number | '',
  risks: number | string,
  screener = 'ครบหนึ่ง ตัวอย่าง',
  summary = risks === 0 ? 'ปกติ' : 'เสี่ยง',
  source: Record<string, string | number> | null = null,
) => {
  const letters = typeof risks === 'string' ? risks : 'R'.repeat(risks).padEnd(9, 'N');
  return env.DB.prepare(
    `INSERT INTO elderly_ok_records (
       budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be,
       summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9, record_json
     ) VALUES (?, ?, ?, ?, ?, 'นาย', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    year,
    `ELDERLY_OK-${year}`,
    row++,
    tambon,
    unitCode,
    name,
    String(birthYear),
    summary,
    screener,
    ...Array.from(letters, (letter) => LABELS[letter] ?? 'ไม่ทราบ'),
    source && JSON.stringify(source),
  );
};

export const waiting = (
  year: string,
  unitCode: string,
  tambon: string,
  name: string,
  age: number,
  moo: string,
  volunteer: string,
  source: Record<string, string> = {},
) =>
  env.DB.prepare(
    'INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES (?, ?, ?, ?, ?, ?)',
  ).bind(
    year,
    `ELDERLY_WAIT-${year}`,
    row++,
    tambon,
    unitCode,
    JSON.stringify({
      คำนำหน้า: 'นาย',
      'ชื่อ-นามสกุล': name,
      'อายุ (ปี)': age,
      หมู่ที่: moo,
      'อสม.รับผิดชอบ': volunteer,
      ...source,
    }),
  );

let id = 0;

/** `shown`: the national ID as the registry shows it, and the day and month of birth. */
export const citizen = (
  name: string,
  birthYear: number | '',
  tambon: string,
  moo: string,
  sex: string,
  group: string,
  shown: { id?: string; day?: string; month?: string } = {},
) => {
  const [first, last] = name.split(' ');
  return env.DB.prepare(
    `INSERT INTO personal_records (
       personal_id, cid_masked, cid_encrypted, cid_hmac, prefix, first_name, last_name, sex,
       birth_day, birth_month, birth_year_be, address, moo, tambon, telephone, doctor1_name,
       elderly_group, diseases_json, is_active
     ) VALUES (?, ?, 'synthetic-cipher', 'synthetic-hmac', 'นาย', ?, ?, ?, ?, ?, ?,
       '99/9 ห้ามแสดง', ?, ?, '0000000000', 'แพทย์ห้ามแสดง', ?, '["โรคห้ามแสดง"]', 1)`,
  ).bind(
    `eld-${id++}`,
    shown.id ?? 'X-XXXX-XXXXX-XX-X',
    first,
    last,
    sex,
    shown.day ?? '',
    shown.month ?? '',
    String(birthYear),
    moo,
    tambon,
    group,
  );
};

export const syncedRun = (year: string, module: DatasetModuleKey) => [
  env.DB.prepare(
    "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, ?, ?, 'committed', ?, 1, 1)",
  ).bind(`${module}-${year}`, year, module, 'd'.repeat(64)),
  env.DB.prepare(
    "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES (?, ?, ?, '25/12/2569 08:04', 'ok')",
  ).bind(year, module, `${module}-${year}`),
];
