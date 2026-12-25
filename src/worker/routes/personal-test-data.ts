import { env } from 'cloudflare:workers';
import { personalListResponseSchema, ROLES } from '@shared/index';
import { expect } from 'vitest';
import { createApp } from '../app';
import { createSession, LOCAL_HTTP_SESSION_COOKIE_NAME } from '../services/session';

/** Synthetic registry for the tests of `/api/personal/*` (ADR-0021). Ages count from 2569. */

const NOW_MS = Date.UTC(2026, 11, 26, 3, 0, 0);
export const PII_KEY = '01'.repeat(32);
export const TAMBON = 'บ้านกลาง';
export const OTHER_TAMBON = 'หัวเมือง';

const app = createApp({ now: () => NOW_MS });
const testEnv = { ...env, PERSONAL_PII_KEY: PII_KEY };

export interface Person {
  hospcode?: string;
  tambon?: string;
  moo?: string;
  address?: string;
  born?: string;
  group?: string;
  osk?: string;
  telephone?: string;
  doctor1?: string;
  doctor2?: string;
  doctor3?: string;
  sex?: string;
  diseases?: string[];
  /** Prefix, first name and last name. */
  name?: [string, string, string];
  cidHmac?: string;
  active?: number;
  pending?: boolean;
}

/** Unless told otherwise, everybody is 49, has three doctors, a phone number and a house of their own. */
export async function addPeople(people: Record<string, Person>) {
  let house = 100;
  await env.DB.batch(
    Object.entries(people).map(([id, p]) =>
      env.DB.prepare(
        `INSERT INTO personal_records (
           personal_id, cid_masked, cid_hmac, hospcode, prefix, first_name, last_name, sex,
           tambon, moo, address, birth_year_be, elderly_group, osk_status, diseases_json, telephone,
           doctor1_name, doctor2_name, doctor3_name, is_active, detail_synced_at
         ) VALUES (?, '1-1111-1111X-XX-X', ${Array(19).fill('?').join(', ')})`,
      ).bind(
        id,
        p.cidHmac ?? `hmac-${id}`,
        p.hospcode ?? 'GA0000588',
        ...(p.name ?? ['นาย', 'ทดสอบ', `สมมุติ${id}`]),
        p.sex ?? 'ชาย',
        p.tambon ?? TAMBON,
        p.moo ?? '01',
        p.address ?? String(house++),
        p.born ?? '2520',
        p.group ?? '',
        p.osk ?? 'ไม่เป็นสมาชิก',
        JSON.stringify(p.diseases ?? ['ไม่ทราบ / ไม่ระบุ']),
        p.telephone ?? '0812345678',
        p.doctor1 ?? 'นางอสม ตัวอย่าง',
        p.doctor2 ?? 'นางสาวหมอสอง ตัวอย่าง',
        p.doctor3 ?? 'นายแพทย์หมอสาม ตัวอย่าง',
        p.active ?? 1,
        p.pending ? null : '2026-12-23T01:00:00Z',
      ),
    ),
  );
}

export async function cookieFor(role: string) {
  const email = `${role.toLowerCase()}@example.test`;
  await env.DB.prepare(
    'INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES (?, ?, ?, 1)',
  )
    .bind(email, '', role)
    .run();
  const { rawToken } = await createSession(env.DB, email, NOW_MS);
  return `${LOCAL_HTTP_SESSION_COOKIE_NAME}=${rawToken}`;
}

let adminCookie: string;

export const get = (path: string, cookie = adminCookie) =>
  app.request(path, { headers: { Cookie: cookie } }, testEnv);

export async function list(filters: Record<string, string>) {
  const res = await get(`/api/personal?${new URLSearchParams(filters).toString()}`);
  expect(res.status).toBe(200);
  return personalListResponseSchema.parse(await res.json());
}

/** Units and villages without anybody in the registry, and a district user who is signed in. */
export async function seedPlaces() {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM personal_records'),
    env.DB.prepare('DELETE FROM villages'),
    env.DB.prepare('DELETE FROM units'),
    env.DB.prepare(
      "UPDATE personal_sync_meta SET last_list_sync_at = '20/12/2569 08:00:00' WHERE id = 1",
    ),
    env.DB.prepare(
      `INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES
         ('00588', 'หน่วยหนึ่ง', '${TAMBON}', 'GA0000588', 'รพ.สต.', 1),
         ('00589', 'หน่วยสอง', '${TAMBON}', 'GA0000589', 'รพ.สต.', 1),
         ('00590', 'หน่วยที่ไม่มีรหัส', '${OTHER_TAMBON}', '', 'รพ.สต.', 1),
         ('00592', 'หน่วยที่ไม่มีหมู่บ้าน', '${OTHER_TAMBON}', 'GA0000592', 'รพ.สต.', 1),
         ('00591', 'หน่วยที่ปิดแล้ว', '${OTHER_TAMBON}', 'GA0000591', 'รพ.สต.', 0),
         ('00500', 'สำนักงานสาธารณสุขอำเภอตัวอย่าง', '${TAMBON}', 'GA0000500', 'สำนักงานสาธารณสุขอำเภอ', 1)`,
    ),
    env.DB.prepare(
      `INSERT INTO villages (code, subdistrict_code, tambon, village_no, name_th, unit_code, active) VALUES
         ('54060201', '540602', '${TAMBON}', 1, 'บ้านหนึ่ง', '00588', 1),
         ('54060202', '540602', '${TAMBON}', 2, 'บ้านสอง', '00589', 1),
         ('54060203', '540602', '${TAMBON}', 3, 'บ้านสาม', '', 1),
         ('54060204', '540602', '${TAMBON}', 4, 'บ้านสี่', '00500', 1),
         ('54060501', '540605', '${OTHER_TAMBON}', 1, 'บ้านห้า', '00590', 1),
         ('54060502', '540605', '${OTHER_TAMBON}', 2, 'บ้านหก', '00591', 1)`,
    ),
  ]);
  adminCookie = await cookieFor(ROLES.ADMIN);
}
