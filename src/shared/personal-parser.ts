/**
 * Parsers for upstream `3doctor.hss.moph.go.th` Personal Registry endpoints (ADR-0008):
 * - Stage 1: `GET /main/PersonalController/fetch_personal` (DataTables JSON)
 * - Stage 2: `GET /main/PersonalController/modalPersonal?id=<id>&cid=<cid>` (Bootstrap HTML form)
 *
 * Designed for `< 2ms` CPU inside Cloudflare Workers Free (non-backtracking targeted regexes,
 * zero DOM/HTML-parser library overhead) and 100% usable in Node.js tests.
 */

import { formatMaskedCid, normalizeThaiCid } from './personal-crypto';

export const PERSONAL_ELDERLY_GROUP_MAP: Readonly<Record<string, string>> = Object.freeze({
  '1': 'กลุ่มติดสังคม',
  '2': 'กลุ่มติดบ้าน',
  '3': 'กลุ่มติดเตียง',
  '4': 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ',
});

export const PERSONAL_ELDERLY_GROUPS = Object.freeze(
  Object.values(PERSONAL_ELDERLY_GROUP_MAP),
) as readonly string[];

export const PERSONAL_OSK_STATUS_MAP: Readonly<Record<string, string>> = Object.freeze({
  '1': 'เป็นสมาชิก',
  '2': 'ไม่เป็นสมาชิก',
});

export const PERSONAL_OSK_STATUSES = Object.freeze(
  Object.values(PERSONAL_OSK_STATUS_MAP),
) as readonly string[];

export const PERSONAL_DISEASE_FIELDS = Object.freeze([
  { name: 'dise1', label: 'โรคปอดและโรคทางเดินหายใจเรื้อรัง' },
  { name: 'dise2', label: 'โรคหัวใจและหลอดเลือด' },
  { name: 'dise3', label: 'โรคไตวายเรื้อรัง' },
  { name: 'dise4', label: 'โรคหลอดเลือดสมอง' },
  { name: 'dise5', label: 'โรคอ้วน' },
  { name: 'dise6', label: 'โรคมะเร็ง' },
  { name: 'dise7', label: 'โรคเบาหวาน' },
  { name: 'dise8', label: 'โรคความดันโลหิตสูง' },
  { name: 'dise_no', label: 'ไม่ทราบ / ไม่ระบุ' },
] as const);

/** Without the tick box for "not known", which records no disease. */
export const CLINICAL_DISEASE_FIELDS = PERSONAL_DISEASE_FIELDS.filter((d) => d.name !== 'dise_no');

export const PERSONAL_DISEASE_LABELS = Object.freeze(
  PERSONAL_DISEASE_FIELDS.map((d) => d.label),
) as readonly string[];

export interface ParsedPersonalListRow {
  personalId: string;
  /** Ephemeral 13-digit CID used strictly in Worker RAM for encryption & modalPersonal fetch. */
  rawCid: string;
  cidMasked: string;
  prefix: string;
  firstName: string;
  lastName: string;
  tambon: string;
  amphoe: string;
  changwat: string;
  listStatus: string;
  listHash: string;
}

export interface ParsedPersonalListPage {
  draw: number;
  recordsTotal: number;
  recordsFiltered: number;
  rawRowCount: number;
  rows: ParsedPersonalListRow[];
}

export interface ParsedPersonalModalDetail {
  personalId: string;
  /** Ephemeral 13-digit citizen CID — must be encrypted with AES-256-GCM before D1 storage. */
  rawCid: string;
  cidMasked: string;
  hospcode: string;
  prefix: string;
  firstName: string;
  lastName: string;
  sex: string;
  birthDay: string;
  birthMonth: string;
  birthYearBe: string;
  telephone: string;
  address: string;
  moo: string;
  soi: string;
  road: string;
  changwat: string;
  amphoe: string;
  tambon: string;
  doctor1Name: string;
  doctor1Tel: string;
  /** Ephemeral 13-digit อสม. CID — must be encrypted with AES-256-GCM before D1 storage. */
  doctor1RawCid: string;
  doctor2Name: string;
  doctor2Tel: string;
  doctor3Name: string;
  doctor3Tel: string;
  elderlyGroup: string;
  oskStatus: string;
  diseases: string[];
  detailHash: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function stripHtmlTags(input: unknown): string {
  if (input === null || input === undefined) return '';
  return decodeHtmlEntities(String(input).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeOptionalField(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') return '';
  return trimmed;
}

function extractDataAttr(html: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']+)["']`, 'i');
  return html.match(re)?.[1]?.trim() ?? '';
}

async function sha256Hex(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Parses a DataTables JSON payload from `GET /main/PersonalController/fetch_personal`.
 */
export async function parsePersonalListResponse(body: unknown): Promise<ParsedPersonalListPage> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Upstream fetch_personal returned non-object JSON');
  }

  const obj = body as Record<string, unknown>;
  const draw = Number.parseInt(String(obj.draw ?? '0'), 10) || 0;
  const recordsTotal = Math.max(0, Number.parseInt(String(obj.recordsTotal ?? '0'), 10) || 0);
  const recordsFiltered = Math.max(0, Number.parseInt(String(obj.recordsFiltered ?? '0'), 10) || 0);
  const rawData = Array.isArray(obj.data) ? obj.data : [];

  const rows: ParsedPersonalListRow[] = [];

  for (const item of rawData) {
    if (!Array.isArray(item) || item.length < 9) continue;

    const detailHtml = String(item[7] ?? '');
    const deleteHtml = String(item[9] ?? '');

    const personalId =
      extractDataAttr(detailHtml, 'data-id') || extractDataAttr(deleteHtml, 'data-id');
    if (!personalId || !/^\d+$/.test(personalId)) continue;

    const rawCid = normalizeThaiCid(
      extractDataAttr(detailHtml, 'data-cid') || extractDataAttr(deleteHtml, 'data-cid'),
    );
    const col0Text = stripHtmlTags(item[0]);
    const cidMasked = formatMaskedCid(rawCid || col0Text);

    const prefix = stripHtmlTags(item[1]);
    const firstName = stripHtmlTags(item[2]);
    const lastName = stripHtmlTags(item[3]);
    const tambon = stripHtmlTags(item[4]);
    const amphoe = stripHtmlTags(item[5]);
    const changwat = stripHtmlTags(item[6]);
    const listStatus = stripHtmlTags(item[8]);

    const listHash = await sha256Hex([
      personalId,
      cidMasked,
      prefix,
      firstName,
      lastName,
      tambon,
      amphoe,
      changwat,
      listStatus,
    ]);

    rows.push({
      personalId,
      rawCid,
      cidMasked,
      prefix,
      firstName,
      lastName,
      tambon,
      amphoe,
      changwat,
      listStatus,
      listHash,
    });
  }

  return {
    draw,
    recordsTotal,
    recordsFiltered,
    rawRowCount: rawData.length,
    rows,
  };
}

function getTagAttr(tag: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = tag.match(re);
  return decodeHtmlEntities((match?.[1] ?? match?.[2] ?? '').trim());
}

function hasBooleanAttr(tag: string, attrName: string): boolean {
  const re = new RegExp(`\\b${attrName}(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+))?(?=[\\s/>])`, 'i');
  return re.test(tag);
}

/**
 * Extracts all `<input ...>` tags keyed by `name` in a single linear pass over the HTML.
 */
function scanInputTags(html: string): Map<string, string[]> {
  const byName = new Map<string, string[]>();
  const re = /<input\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const tag = match[0];
    const name = getTagAttr(tag, 'name');
    if (!name) continue;
    const list = byName.get(name);
    if (list) {
      list.push(tag);
    } else {
      byName.set(name, [tag]);
    }
  }
  return byName;
}

/**
 * Extracts selected `<option>` `{ value, label }` for every `<select name="...">` in one pass.
 */
function scanSelectedOptions(html: string): Map<string, { value: string; label: string }> {
  const result = new Map<string, { value: string; label: string }>();
  const selectRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
  let selectMatch: RegExpExecArray | null;

  while ((selectMatch = selectRe.exec(html)) !== null) {
    const openAttrs = selectMatch[1] ?? '';
    const inner = selectMatch[2] ?? '';
    const name = getTagAttr(`<select ${openAttrs}>`, 'name');
    if (!name) continue;

    const optionRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
    let optMatch: RegExpExecArray | null;
    while ((optMatch = optionRe.exec(inner)) !== null) {
      const optOpen = `<option ${optMatch[1] ?? ''}>`;
      if (!hasBooleanAttr(optOpen, 'selected')) continue;
      const value = getTagAttr(optOpen, 'value');
      const label = stripHtmlTags(optMatch[2] ?? '');
      if (value === '' && /^—/.test(label)) {
        result.set(name, { value: '', label: '' });
      } else {
        result.set(name, { value, label });
      }
      break;
    }
  }

  return result;
}

function getInputValue(inputs: Map<string, string[]>, name: string): string {
  const firstTag = inputs.get(name)?.[0];
  return firstTag ? getTagAttr(firstTag, 'value') : '';
}

function getCheckedRadioValue(inputs: Map<string, string[]>, name: string): string {
  const tags = inputs.get(name) ?? [];
  for (const tag of tags) {
    if (hasBooleanAttr(tag, 'checked')) {
      return getTagAttr(tag, 'value');
    }
  }
  return '';
}

function isCheckboxChecked(inputs: Map<string, string[]>, name: string): boolean {
  const tags = inputs.get(name) ?? [];
  return tags.some((tag) => hasBooleanAttr(tag, 'checked'));
}

function stripLocationCodePrefix(rawValue: string, label: string): string {
  if (label && !/^—/.test(label)) return label.trim();
  const dashIdx = rawValue.indexOf('-');
  if (dashIdx > 0) return rawValue.slice(dashIdx + 1).trim();
  return rawValue.trim();
}

/**
 * Parses the Bootstrap HTML modal returned by `GET /main/PersonalController/modalPersonal`.
 * Throws if the response does not contain `#formPersonal` / `myForm` (e.g. session expired HTML).
 */
export async function parsePersonalModalHtml(
  html: string,
  fallbackPersonalId = '',
): Promise<ParsedPersonalModalDetail> {
  if (
    typeof html !== 'string' ||
    (!html.includes('id="formPersonal"') && !html.includes('id="myForm"'))
  ) {
    throw new Error('Upstream modalPersonal returned unexpected HTML (missing formPersonal)');
  }

  const inputs = scanInputTags(html);
  const selects = scanSelectedOptions(html);

  const personalId = getInputValue(inputs, 'no') || fallbackPersonalId.trim();
  if (!personalId) {
    throw new Error('Upstream modalPersonal missing personalId (no)');
  }

  const rawCid = normalizeThaiCid(getInputValue(inputs, 'inputCid'));
  const cidMasked = formatMaskedCid(rawCid);
  const hospcode = getInputValue(inputs, 'hospcode').toUpperCase();

  const prenameSel = selects.get('prename');
  const prefix = prenameSel?.label ?? '';
  const firstName = getInputValue(inputs, 'inputName');
  const lastName = getInputValue(inputs, 'inputLastName');

  const sexSel = selects.get('sex');
  const sex = sexSel?.label ?? '';

  const birthDay = selects.get('bday')?.value ?? '';
  const birthMonth = selects.get('bmouth')?.value ?? '';
  const birthYearBe = selects.get('byear')?.value ?? '';

  const telephone = normalizeOptionalField(getInputValue(inputs, 'inputTelephone'));
  const address = normalizeOptionalField(getInputValue(inputs, 'inputAddress'));
  const moo = normalizeOptionalField(getInputValue(inputs, 'inputMoo'));
  const soi = normalizeOptionalField(getInputValue(inputs, 'inputSoi'));
  const road = normalizeOptionalField(getInputValue(inputs, 'inputRoad'));

  const pvSel = selects.get('select_pv');
  const apSel = selects.get('select_ap');
  const tbSel = selects.get('select_tb');
  const changwat = stripLocationCodePrefix(pvSel?.value ?? '', pvSel?.label ?? '');
  const amphoe = stripLocationCodePrefix(apSel?.value ?? '', apSel?.label ?? '');
  const tambon = stripLocationCodePrefix(tbSel?.value ?? '', tbSel?.label ?? '');

  const doctor1Name = normalizeOptionalField(getInputValue(inputs, 'nameDoctor1'));
  const doctor1Tel = normalizeOptionalField(getInputValue(inputs, 'telDoctor1'));
  const doctor1RawCid = normalizeThaiCid(getInputValue(inputs, 'cidDoctor1'));

  const doctor2Name = normalizeOptionalField(getInputValue(inputs, 'nameDoctor2'));
  const doctor2Tel = normalizeOptionalField(getInputValue(inputs, 'telDoctor2'));

  const doctor3Name = normalizeOptionalField(getInputValue(inputs, 'nameDoctor3'));
  const doctor3Tel = normalizeOptionalField(getInputValue(inputs, 'telDoctor3'));

  const elderlyCode = getCheckedRadioValue(inputs, 'disease_group');
  const elderlyGroup = PERSONAL_ELDERLY_GROUP_MAP[elderlyCode] ?? '';

  const oskCode = getCheckedRadioValue(inputs, 'osk_status');
  const oskStatus = PERSONAL_OSK_STATUS_MAP[oskCode] ?? '';

  const diseases: string[] = [];
  for (const field of PERSONAL_DISEASE_FIELDS) {
    if (isCheckboxChecked(inputs, field.name)) {
      diseases.push(field.label);
    }
  }

  const detailHash = await sha256Hex({
    personalId,
    rawCid,
    hospcode,
    prefix,
    firstName,
    lastName,
    sex,
    birthDay,
    birthMonth,
    birthYearBe,
    telephone,
    address,
    moo,
    soi,
    road,
    changwat,
    amphoe,
    tambon,
    doctor1Name,
    doctor1Tel,
    doctor1RawCid,
    doctor2Name,
    doctor2Tel,
    doctor3Name,
    doctor3Tel,
    elderlyGroup,
    oskStatus,
    diseases,
  });

  return {
    personalId,
    rawCid,
    cidMasked,
    hospcode,
    prefix,
    firstName,
    lastName,
    sex,
    birthDay,
    birthMonth,
    birthYearBe,
    telephone,
    address,
    moo,
    soi,
    road,
    changwat,
    amphoe,
    tambon,
    doctor1Name,
    doctor1Tel,
    doctor1RawCid,
    doctor2Name,
    doctor2Tel,
    doctor3Name,
    doctor3Tel,
    elderlyGroup,
    oskStatus,
    diseases,
    detailHash,
  };
}
