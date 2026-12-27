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

/** Fields of a national ID. What their column cannot take is no less personal. */
const ID_FIELDS: ReadonlySet<string> = new Set([
  'inputCid',
  'cidDoctor1',
  'data-cid',
  nameByPosition(0),
]);

/** They belong to the session that reads the form, so they say nothing about the person (#190). */
const SESSION_FIELDS: ReadonlySet<string> = new Set(['ses_idName', 'csrf_test_name']);

/** Cuts a national ID to its first 8 digits. A value that is nothing but 13 digits is always one. */
function cutRegistryId(text: string): string {
  const cid = normalizeThaiCid(text);
  return cid ? cutNationalIds(cid) : cutNationalIds(text);
}

/** Whether a field of the source must be stored as ciphertext (ADR-0027, decision 11). */
export function isSecretSourceField(name: string, value: string): boolean {
  return ID_FIELDS.has(name) || cutRegistryId(value) !== value;
}

/** Collects what the source sent about a person and no column holds in full. */
class SourceFields {
  private readonly fields: Array<readonly [name: string, value: string]> = [];

  keep(name: string, value: string): void {
    this.fields.push([name, value]);
  }

  /** Returns the text that a plain column may hold. Where that is a cut one, keeps the full text. */
  cutForColumn(name: string, text: string): string {
    const cut = cutRegistryId(text);
    if (cut !== text) this.keep(name, text);
    return cut;
  }

  /** The fields that count as a change of the person. */
  hashed() {
    return this.fields.filter(([name]) => !SESSION_FIELDS.has(name));
  }

  toRecord(): Record<string, string> {
    const record = new Map<string, string>();
    for (const [name, value] of this.fields) {
      record.set(uniqueName(cutNationalIds(name), record), value);
    }
    return Object.fromEntries(record);
  }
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

    const fields = new SourceFields();
    const sentCid =
      extractDataAttr(detailHtml, 'data-cid') || extractDataAttr(deleteHtml, 'data-cid');
    const rawCid = normalizeThaiCid(sentCid);
    if (sentCid && !rawCid) fields.keep('data-cid', sentCid);
    const col0Text = stripHtmlTags(item[0]);
    const cidMasked = formatMaskedCid(rawCid || col0Text);
    if (col0Text && !formatMaskedCid(col0Text)) fields.keep(nameByPosition(0), col0Text);

    const readCell = (index: number) =>
      fields.cutForColumn(nameByPosition(index), stripHtmlTags(item[index]));
    const prefix = readCell(1);
    const firstName = readCell(2);
    const lastName = readCell(3);
    const tambon = readCell(4);
    const amphoe = readCell(5);
    const changwat = readCell(6);
    const listStatus = readCell(8);
    for (let index = KNOWN_LIST_CELLS; index < item.length; index++) {
      // A cell without text, such as a button with an icon, is kept as it was sent
      const content = stripHtmlTags(item[index]) || String(item[index] ?? '').trim();
      if (content) fields.keep(nameByPosition(index), content);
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
      ...(fields.hashed().length > 0 ? [fields.hashed()] : []),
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
      sourceFields: fields.toRecord(),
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

/**
 * The attributes of a tag: a `>` inside a quoted value does not end it. Only one alternative can
 * match at any place, or a tag without its `>` would take exponential time.
 */
const QUOTED_VALUE = String.raw`=\s*(?:"[^"]*"|'[^']*')`;
const TAG_ATTRS = String.raw`((?:[^>=]|${QUOTED_VALUE}|(?!${QUOTED_VALUE})=)*)`;
const CONTROL_RE = new RegExp(
  String.raw`<input\b${TAG_ATTRS}>|<(select|textarea)\b${TAG_ATTRS}>([\s\S]*?)</\2>`,
  'gi',
);
const OPTION_RE = new RegExp(String.raw`<option\b${TAG_ATTRS}>([\s\S]*?)</option>`, 'gi');
const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;

/** Reads the attributes of a tag. As in a browser, the first one of a name counts. */
function readAttrs(text: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (const [, name = '', double, single, bare] of text.matchAll(ATTR_RE)) {
    const key = name.toLowerCase();
    if (!attrs.has(key)) {
      attrs.set(key, decodeHtmlEntities(double ?? single ?? bare ?? '').trim());
    }
  }
  return attrs;
}

interface FormValue {
  value: string;
  /** The text of a chosen option, '' for any other control. */
  label: string;
}

function readChosenOptions(html: string): FormValue[] {
  const chosen: FormValue[] = [];
  for (const [, attrText = '', content] of html.matchAll(OPTION_RE)) {
    const attrs = readAttrs(attrText);
    if (!attrs.has('selected')) continue;
    const value = attrs.get('value') ?? '';
    const label = stripHtmlTags(content);
    const isPlaceholder = value === '' && /^—/.test(label);
    chosen.push({ value, label: isPlaceholder ? '' : label });
  }
  return chosen;
}

/**
 * Reads the values of every named control in one pass. A name without a value has an empty list:
 * nothing is ticked, or the source marks no option. The first option, which a browser shows then,
 * is nobody's choice.
 */
function readFormValues(html: string): Map<string, FormValue[]> {
  const form = new Map<string, FormValue[]>();
  for (const [, inputAttrs, kind, otherAttrs, content = ''] of html.matchAll(CONTROL_RE)) {
    const attrs = readAttrs(inputAttrs ?? otherAttrs ?? '');
    const name = attrs.get('name');
    if (!name) continue;
    const values = form.get(name) ?? [];
    form.set(name, values);

    if (kind?.toLowerCase() === 'select') {
      values.push(...readChosenOptions(content));
    } else if (kind) {
      values.push({ value: decodeHtmlEntities(content).trim(), label: '' });
    } else if (!/^(?:radio|checkbox)$/i.test(attrs.get('type') ?? '')) {
      values.push({ value: attrs.get('value') ?? '', label: '' });
    } else if (attrs.has('checked')) {
      values.push({ value: attrs.get('value') ?? 'on', label: '' });
    }
  }
  return form;
}

/**
 * Hands the values of a form to the columns. What no column takes is kept in `fields`, so a field
 * that the code does not know, or that comes twice, is not lost.
 */
class FormReader {
  readonly fields = new SourceFields();
  private readonly form: Map<string, FormValue[]>;

  constructor(html: string) {
    this.form = readFormValues(html);
  }

  /** Takes the first value of a field, or nothing when the field has none. */
  take(name: string): FormValue | undefined {
    const values = this.form.get(name);
    const first = values?.shift();
    if (values?.length === 0) this.form.delete(name);
    return first;
  }

  text(name: string): string {
    return this.fields.cutForColumn(name, this.take(name)?.value ?? '');
  }

  optionalText(name: string): string {
    return normalizeOptionalField(this.text(name));
  }

  /** Its column takes 13 digits only, so anything else is kept with the other fields. */
  cid(name: string): string {
    const value = this.take(name)?.value ?? '';
    const cid = normalizeThaiCid(value);
    if (value && !cid) this.fields.keep(name, value);
    return cid;
  }

  /** For a column that holds the label: the raw code is kept with the other fields. */
  code(name: string): string {
    if (!this.form.has(name)) return '';
    const value = this.take(name)?.value ?? '';
    this.fields.keep(name, value);
    return value;
  }

  label(name: string, toLabel = (_code: string, label: string) => label): string {
    const label = this.form.get(name)?.[0]?.label ?? '';
    return this.fields.cutForColumn(labelName(name), toLabel(this.code(name), label));
  }

  /** Keeps every field that is left. One without a value is kept too, as ''. */
  keepRest(): SourceFields {
    for (const [name, values] of this.form) {
      if (values.length === 0) this.fields.keep(name, '');
      for (const { value, label } of values) {
        this.fields.keep(name, value);
        if (label && label !== value) this.fields.keep(labelName(name), label);
      }
    }
    this.form.clear();
    return this.fields;
  }
}

/** The name under which the text of a chosen option is kept, next to its code. */
function labelName(name: string): string {
  return `${name} (ข้อความ)`;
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

  const form = new FormReader(html);

  const personalId = form.take('no')?.value || fallbackPersonalId.trim();
  if (!personalId) {
    throw new Error('Upstream modalPersonal missing personalId (no)');
  }

  const rawCid = form.cid('inputCid');
  const cidMasked = formatMaskedCid(rawCid);
  const hospcode = form.text('hospcode').toUpperCase();

  const prefix = form.label('prename');
  const firstName = form.text('inputName');
  const lastName = form.text('inputLastName');
  const sex = form.label('sex');

  const birthDay = form.text('bday');
  const birthMonth = form.text('bmouth');
  const birthYearBe = form.text('byear');

  const telephone = form.optionalText('inputTelephone');
  const address = form.optionalText('inputAddress');
  const moo = form.optionalText('inputMoo');
  const soi = form.optionalText('inputSoi');
  const road = form.optionalText('inputRoad');

  const changwat = form.label('select_pv', stripLocationCodePrefix);
  const amphoe = form.label('select_ap', stripLocationCodePrefix);
  const tambon = form.label('select_tb', stripLocationCodePrefix);

  const doctor1Name = form.optionalText('nameDoctor1');
  const doctor1Tel = form.optionalText('telDoctor1');
  const doctor1RawCid = form.cid('cidDoctor1');

  const doctor2Name = form.optionalText('nameDoctor2');
  const doctor2Tel = form.optionalText('telDoctor2');

  const doctor3Name = form.optionalText('nameDoctor3');
  const doctor3Tel = form.optionalText('telDoctor3');

  const elderlyGroup = PERSONAL_ELDERLY_GROUP_MAP[form.code('disease_group')] ?? '';
  const oskStatus = PERSONAL_OSK_STATUS_MAP[form.code('osk_status')] ?? '';

  const diseases: string[] = PERSONAL_DISEASE_FIELDS.filter((field) => form.take(field.name)).map(
    (field) => field.label,
  );

  const fields = form.keepRest();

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
    otherFields: fields.hashed(),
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
    sourceFields: fields.toRecord(),
    detailHash,
  };
}
