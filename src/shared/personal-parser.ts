/**
 * Parsers for upstream `3doctor.hss.moph.go.th` Personal Registry endpoints (ADR-0008):
 * - Stage 1: `GET /main/PersonalController/fetch_personal` (DataTables JSON)
 * - Stage 2: `GET /main/PersonalController/modalPersonal?id=<id>&cid=<cid>` (Bootstrap HTML form)
 *
 * Designed for `< 2ms` CPU inside Cloudflare Workers Free (non-backtracking targeted regexes,
 * zero DOM/HTML-parser library overhead) and 100% usable in Node.js tests.
 */

import { cutNationalIds } from './pdpa';
import { formatMaskedCid, normalizeThaiCid } from './personal-crypto';
import { nameByPosition, uniqueName } from './source-columns';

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
  /**
   * What the source sent and no column holds in full, by the name of the source (ADR-0027). It may
   * hold a full national ID, so it must be encrypted before D1 storage.
   */
  sourceFields: Record<string, string>;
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
  /**
   * What the source sent and no column holds in full, by the name of the source (ADR-0027). It may
   * hold a full national ID, so it must be encrypted before D1 storage.
   */
  sourceFields: Record<string, string>;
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

/** A field of the source by its name. Names can repeat until `toRecord` numbers them. */
type SourceField = readonly [name: string, value: string];

function toRecord(fields: readonly SourceField[]): Record<string, string> {
  const record = new Map<string, string>();
  for (const [name, value] of fields) {
    record.set(uniqueName(cutNationalIds(name), record), value);
  }
  return Object.fromEntries(record);
}

/**
 * Returns the text that a column without encryption may hold. A full national ID in it is cut, and
 * the full text joins `fields`, which are encrypted before they are stored.
 */
function cutForColumn(name: string, text: string, fields: SourceField[]): string {
  const cut = cutNationalIds(text);
  if (cut !== text) fields.push([name, text]);
  return cut;
}

/** Cells of a list row that have a meaning today. Later ones are kept by their position. */
const KNOWN_LIST_CELLS = 10;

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

    const fields: SourceField[] = [];
    const readCell = (index: number) =>
      cutForColumn(nameByPosition(index), stripHtmlTags(item[index]), fields);
    const prefix = readCell(1);
    const firstName = readCell(2);
    const lastName = readCell(3);
    const tambon = readCell(4);
    const amphoe = readCell(5);
    const changwat = readCell(6);
    const listStatus = readCell(8);
    for (let index = KNOWN_LIST_CELLS; index < item.length; index++) {
      const text = stripHtmlTags(item[index]);
      if (text) fields.push([nameByPosition(index), text]);
    }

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
      // Nothing is added for a row without such fields: a new hash fetches the details again
      ...(fields.length > 0 ? [fields] : []),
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
      sourceFields: toRecord(fields),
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

interface SelectedOption {
  value: string;
  label: string;
}

/**
 * Extracts the selected `<option>`s of every `<select name="...">` in one pass. A select where the
 * source marks none has an empty list: the first option that a browser shows is nobody's choice.
 */
function scanSelectedOptions(html: string): Map<string, SelectedOption[]> {
  const result = new Map<string, SelectedOption[]>();
  const selectRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
  let selectMatch: RegExpExecArray | null;

  while ((selectMatch = selectRe.exec(html)) !== null) {
    const openAttrs = selectMatch[1] ?? '';
    const inner = selectMatch[2] ?? '';
    const name = getTagAttr(`<select ${openAttrs}>`, 'name');
    if (!name) continue;
    const selected = result.get(name) ?? [];
    result.set(name, selected);

    const optionRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
    let optMatch: RegExpExecArray | null;
    while ((optMatch = optionRe.exec(inner)) !== null) {
      const optOpen = `<option ${optMatch[1] ?? ''}>`;
      if (!hasBooleanAttr(optOpen, 'selected')) continue;
      const value = getTagAttr(optOpen, 'value');
      const label = stripHtmlTags(optMatch[2] ?? '');
      const isPlaceholder = value === '' && /^—/.test(label);
      selected.push({ value, label: isPlaceholder ? '' : label });
    }
  }

  return result;
}

/** Extracts the text of every `<textarea name="...">`. */
function scanTextareas(html: string): SourceField[] {
  return Array.from(
    html.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi),
    (match): SourceField => [
      getTagAttr(`<textarea ${match[1] ?? ''}>`, 'name'),
      decodeHtmlEntities(match[2] ?? '').trim(),
    ],
  ).filter(([name]) => name);
}

/** Selects whose label is in a column. Only their code is kept with the other fields. */
const SELECTS_WITH_LABEL_COLUMN: ReadonlySet<string> = new Set([
  'prename',
  'sex',
  'select_pv',
  'select_ap',
  'select_tb',
]);

/** Fields that a column holds as sent. Any other name on the form is kept, known or not. */
const FIELDS_WITH_COLUMN: ReadonlySet<string> = new Set([
  'no',
  'inputCid',
  'hospcode',
  'inputName',
  'inputLastName',
  'bday',
  'bmouth',
  'byear',
  'inputTelephone',
  'inputAddress',
  'inputMoo',
  'inputSoi',
  'inputRoad',
  'cidDoctor1',
  'nameDoctor1',
  'telDoctor1',
  'nameDoctor2',
  'telDoctor2',
  'nameDoctor3',
  'telDoctor3',
  ...PERSONAL_DISEASE_FIELDS.map((d) => d.name),
]);

/** Fields of a national ID. What their column cannot take is no less personal. */
export const PERSONAL_ID_FIELDS: ReadonlySet<string> = new Set(['inputCid', 'cidDoctor1']);

/** They belong to the session that reads the form, so they say nothing about the person (#190). */
const SESSION_FIELDS: ReadonlySet<string> = new Set(['ses_idName', 'csrf_test_name']);

/** Every field of the form without a column. One without a value is kept too, as ''. */
function collectOtherFields(
  html: string,
  inputs: Map<string, string[]>,
  selects: Map<string, SelectedOption[]>,
): SourceField[] {
  const fields: SourceField[] = [];

  for (const [name, tags] of inputs) {
    if (FIELDS_WITH_COLUMN.has(name)) continue;
    const values: string[] = [];
    for (const tag of tags) {
      const value = getTagAttr(tag, 'value');
      if (!/^(?:radio|checkbox)$/i.test(getTagAttr(tag, 'type'))) values.push(value);
      else if (hasBooleanAttr(tag, 'checked')) values.push(value || 'on');
    }
    for (const value of values.length > 0 ? values : ['']) fields.push([name, value]);
  }

  for (const [name, options] of selects) {
    if (FIELDS_WITH_COLUMN.has(name)) continue;
    if (options.length === 0) fields.push([name, '']);
    for (const { value, label } of options) {
      fields.push([name, value]);
      if (label && label !== value && !SELECTS_WITH_LABEL_COLUMN.has(name)) {
        fields.push([`${name} (ข้อความ)`, label]);
      }
    }
  }

  return [...fields, ...scanTextareas(html)];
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

  const fields = collectOtherFields(html, inputs, selects);
  const readText = (name: string) => cutForColumn(name, getInputValue(inputs, name), fields);
  const readOptionalText = (name: string) => normalizeOptionalField(readText(name));
  /** Its column takes 13 digits only, so anything else is kept with the other fields. */
  const readCid = (name: string) => {
    const value = getInputValue(inputs, name);
    const cid = normalizeThaiCid(value);
    if (value && !cid) fields.push([name, value]);
    return cid;
  };

  const rawCid = readCid('inputCid');
  const cidMasked = formatMaskedCid(rawCid);
  const hospcode = readText('hospcode').toUpperCase();

  const prenameSel = selects.get('prename')?.[0];
  const prefix = prenameSel?.label ?? '';
  const firstName = readText('inputName');
  const lastName = readText('inputLastName');

  const sexSel = selects.get('sex')?.[0];
  const sex = sexSel?.label ?? '';

  const birthDay = selects.get('bday')?.[0]?.value ?? '';
  const birthMonth = selects.get('bmouth')?.[0]?.value ?? '';
  const birthYearBe = selects.get('byear')?.[0]?.value ?? '';

  const telephone = readOptionalText('inputTelephone');
  const address = readOptionalText('inputAddress');
  const moo = readOptionalText('inputMoo');
  const soi = readOptionalText('inputSoi');
  const road = readOptionalText('inputRoad');

  const pvSel = selects.get('select_pv')?.[0];
  const apSel = selects.get('select_ap')?.[0];
  const tbSel = selects.get('select_tb')?.[0];
  const changwat = stripLocationCodePrefix(pvSel?.value ?? '', pvSel?.label ?? '');
  const amphoe = stripLocationCodePrefix(apSel?.value ?? '', apSel?.label ?? '');
  const tambon = stripLocationCodePrefix(tbSel?.value ?? '', tbSel?.label ?? '');

  const doctor1Name = readOptionalText('nameDoctor1');
  const doctor1Tel = readOptionalText('telDoctor1');
  const doctor1RawCid = readCid('cidDoctor1');

  const doctor2Name = readOptionalText('nameDoctor2');
  const doctor2Tel = readOptionalText('telDoctor2');

  const doctor3Name = readOptionalText('nameDoctor3');
  const doctor3Tel = readOptionalText('telDoctor3');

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
    otherFields: fields.filter(([name]) => !SESSION_FIELDS.has(name)),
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
    sourceFields: toRecord(fields),
    detailHash,
  };
}
