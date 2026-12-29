import { describe, expect, it } from 'vitest';
import { parsePersonalListResponse, parsePersonalModalHtml } from './personal-parser';

const SYNTHETIC_MODAL_HTML = `
<div class="modal fade doc-modal" id="formPersonal">
  <form id="myForm" novalidate>
    <input type="hidden" name="csrf_test_name" value="synthetic-csrf-token">
    <input type="hidden" name="no" value="990001">
    <input type="hidden" name="inputCid" value="1234567890123">
    <input type="text" name="hospcode" id="hospcode" value="ga0000588">
    <select id="prename" name="prename">
      <option value="">— เลือก —</option>
      <option value="003">นาย</option>
      <option value="005" selected>นาง</option>
    </select>
    <input type="text" name="inputName" value="ทดสอบ">
    <input type="text" name="inputLastName" value="หนึ่ง">
    <select id="sex" name="sex">
      <option value="1">ชาย</option>
      <option value="2" selected>หญิง</option>
    </select>
    <select id="bday" name="bday">
      <option value="14" selected>14</option>
    </select>
    <select id="bmouth" name="bmouth">
      <option value="04" selected>เม.ย.</option>
    </select>
    <select id="byear" name="byear">
      <option value="2506" selected>2506</option>
    </select>
    <input type="text" name="inputTelephone" value="0812345678">
    <input type="text" name="inputAddress" value="10/1">
    <input type="text" name="inputMoo" value="04">
    <input type="text" name="inputSoi" value="ซอย 1">
    <input type="text" name="inputRoad" value="-">
    <select id="select_pv" name="select_pv">
      <option value="54-แพร่" selected>แพร่</option>
    </select>
    <select id="select_ap" name="select_ap">
      <option value="5406-สอง" selected>สอง</option>
    </select>
    <select id="select_tb" name="select_tb">
      <option value="540602-บ้านกลาง" selected>บ้านกลาง</option>
    </select>
    <input type="hidden" name="cidDoctor1" value="9876543210987">
    <input type="text" name="nameDoctor1" value="นายอสม ทดสอบ" readonly>
    <input type="text" name="telDoctor1" value="0612345678" readonly>
    <input type="text" name="nameDoctor2" value="นางสาวรพสต ทดสอบ" readonly>
    <input type="text" name="telDoctor2" value="" readonly>
    <input type="text" name="nameDoctor3" value="นพ.ทดสอบ รพสอง" readonly>
    <input type="text" name="telDoctor3" value="054000000" readonly>
    <input type="radio" id="chkSocail" name="disease_group" value="1" checked>
    <input type="radio" id="chkHome" name="disease_group" value="2">
    <input type="radio" id="chk_osk_yes" name="osk_status" value="1" checked>
    <input type="radio" id="chk_osk_no" name="osk_status" value="2">
    <input type="checkbox" id="chkDise7" name="dise7" value="d7" checked>
    <input type="checkbox" id="chkDise8" name="dise8" value="d8" checked>
    <input type="checkbox" id="chkDiseNo" name="dise_no" value="d0">
  </form>
</div>
`;

describe('personal-parser', () => {
  it('parses DataTables fetch_personal rows with HTML stripping and deterministic listHash', async () => {
    const payload = {
      draw: '2',
      recordsTotal: 32669,
      recordsFiltered: 32669,
      data: [
        [
          '<div class="text-center psn-cell-cid">1-2345-6789X-XX-X</div>',
          'นาง',
          'ทด**',
          'หนึ**',
          'บ้านกลาง',
          'สอง',
          'แพร่',
          '<button class="btn-personal-detail" data-id="990001" data-cid="1234567890123">รายละเอียด</button>',
          '<span class="doc-status"><i class="far fa-check-circle"></i> ดำเนินการแล้ว</span>',
          '<button class="btn-personal-delete" data-id="990001" data-cid="1234567890123">ลบ</button>',
        ],
      ],
    };

    const parsed = await parsePersonalListResponse(payload);
    expect(parsed.draw).toBe(2);
    expect(parsed.recordsTotal).toBe(32669);
    expect(parsed.rawRowCount).toBe(1);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      personalId: '990001',
      rawCid: '1234567890123',
      cidMasked: '1-2345-6789X-XX-X',
      prefix: 'นาง',
      firstName: 'ทด**',
      lastName: 'หนึ**',
      tambon: 'บ้านกลาง',
      amphoe: 'สอง',
      changwat: 'แพร่',
      listStatus: 'ดำเนินการแล้ว',
    });
    expect(parsed.rows[0]?.listHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('parses modalPersonal HTML into structured fields with normalized optional dashes', async () => {
    const detail = await parsePersonalModalHtml(SYNTHETIC_MODAL_HTML);

    expect(detail).toMatchObject({
      personalId: '990001',
      rawCid: '1234567890123',
      cidMasked: '1-2345-6789X-XX-X',
      hospcode: 'GA0000588',
      prefix: 'นาง',
      firstName: 'ทดสอบ',
      lastName: 'หนึ่ง',
      sex: 'หญิง',
      birthDay: '14',
      birthMonth: '04',
      birthYearBe: '2506',
      telephone: '0812345678',
      address: '10/1',
      moo: '04',
      soi: 'ซอย 1',
      road: '',
      changwat: 'แพร่',
      amphoe: 'สอง',
      tambon: 'บ้านกลาง',
      doctor1Name: 'นายอสม ทดสอบ',
      doctor1Tel: '0612345678',
      doctor1RawCid: '9876543210987',
      doctor2Name: 'นางสาวรพสต ทดสอบ',
      doctor2Tel: '',
      doctor3Name: 'นพ.ทดสอบ รพสอง',
      doctor3Tel: '054000000',
      elderlyGroup: 'กลุ่มติดสังคม',
      oskStatus: 'เป็นสมาชิก',
      diseases: ['โรคเบาหวาน', 'โรคความดันโลหิตสูง'],
    });
    expect(detail.detailHash).toMatch(/^[0-9a-f]{64}$/);
  });

  describe('fields without a column of their own (#190)', () => {
    const parseWith = (html: string) =>
      parsePersonalModalHtml(SYNTHETIC_MODAL_HTML.replace('</form>', `${html}</form>`));

    const OTHER_KNOWN_FIELDS = `
      <input type="hidden" name="cidDoctor2" value="12345">
      <input type="hidden" name="cidDoctor3" value="6789">
      <select name="selDoctor1"><option value="">— เลือก —</option></select>
      <select name="selDoctor2"><option value="" selected>— เลือก —</option></select>
      <select name="selDoctor3"><option value="">— เลือก —</option></select>
      <input type="hidden" name="ses_idName" value="4321">`;

    it('keeps the fields that had none and the raw code of each label', async () => {
      const { sourceFields } = await parseWith(OTHER_KNOWN_FIELDS);

      expect(sourceFields).toEqual({
        csrf_test_name: 'synthetic-csrf-token',
        ses_idName: '4321',
        cidDoctor2: '12345',
        cidDoctor3: '6789',
        selDoctor1: '',
        selDoctor2: '',
        selDoctor3: '',
        prename: '005',
        sex: '2',
        select_pv: '54-แพร่',
        select_ap: '5406-สอง',
        select_tb: '540602-บ้านกลาง',
        disease_group: '1',
        osk_status: '1',
      });
    });

    it('keeps every kind of field that the code does not know', async () => {
      const { sourceFields } = await parseWith(`
        <input type="text" name="newText" value="ข้อความ &amp; อื่น">
        <input type="text" name="newText" value="ช่องที่สอง">
        <textarea name="newNote" rows="2">บันทึก
บรรทัดสอง</textarea>
        <select name="newSelect"><option value="1">ก</option><option value="2" selected>ข</option></select>
        <select name="newYear"><option value="2569" selected>2569</option></select>
        <input type="radio" name="newRadio" value="a"><input type="radio" name="newRadio" value="b" checked>
        <input type="checkbox" name="dise9" value="d9" checked>
        <input type="checkbox" name="newBoxes[]" value="x" checked>
        <input type="checkbox" name="newBoxes[]" value="y">
        <input type="checkbox" name="newBoxes[]" value="z" checked>
        <input type="checkbox" name="newUnticked" value="1">
        <input type="checkbox" name="newPlainBox" checked>`);

      expect(sourceFields).toMatchObject({
        newText: 'ข้อความ & อื่น',
        'newText (2)': 'ช่องที่สอง',
        newNote: 'บันทึก\nบรรทัดสอง',
        newSelect: '2',
        'newSelect (ข้อความ)': 'ข',
        newYear: '2569',
        newRadio: 'b',
        dise9: 'd9',
        'newBoxes[]': 'x',
        'newBoxes[] (2)': 'z',
        newUnticked: '',
        newPlainBox: 'on',
      });
      expect(sourceFields).not.toHaveProperty('newYear (ข้อความ)');
    });

    it('keeps the ID of a person or a doctor that is not a national ID', async () => {
      const { rawCid, doctor1RawCid, sourceFields } = await parsePersonalModalHtml(
        SYNTHETIC_MODAL_HTML.replace('1234567890123', 'G-12345').replace('9876543210987', '54321'),
      );
      expect([rawCid, doctor1RawCid]).toEqual(['', '']);
      expect(sourceFields).toMatchObject({ inputCid: 'G-12345', cidDoctor1: '54321' });
    });

    it('cuts a full national ID in a text column and hands over the full text', async () => {
      const detail = await parsePersonalModalHtml(
        SYNTHETIC_MODAL_HTML.replace('value="10/1"', 'value="10/1 (1111111111111)"'),
      );
      expect(detail.address).toBe('10/1 (11111111XXXXX)');
      expect(detail.sourceFields.inputAddress).toBe('10/1 (1111111111111)');
    });

    it('cuts a national ID in every column, also from a select or with other grouping', async () => {
      const detail = await parsePersonalModalHtml(
        SYNTHETIC_MODAL_HTML.replace('selected>นาง<', 'selected>นาง 1111111111111<')
          .replace('value="2506" selected', 'value="1111111111111" selected')
          .replace('selected>บ้านกลาง<', 'selected>1111111111111<')
          .replace('value="ซอย 1"', 'value="1234-5678-90123"'),
      );
      expect(detail).toMatchObject({
        prefix: 'นาง 11111111XXXXX',
        birthYearBe: '11111111XXXXX',
        tambon: '11111111XXXXX',
        soi: '12345678XXXXX',
      });
      expect(detail.sourceFields).toMatchObject({
        'prename (ข้อความ)': 'นาง 1111111111111',
        byear: '1111111111111',
        'select_tb (ข้อความ)': '1111111111111',
        inputSoi: '1234-5678-90123',
      });
    });

    it('reads a form that breaks off inside a tag', { timeout: 1000 }, async () => {
      const { prefix } = await parsePersonalModalHtml(
        `${SYNTHETIC_MODAL_HTML}<input ${'a="b" '.repeat(300)}`,
      );
      expect(prefix).toBe('นาง');
    });

    it('keeps a known field that comes twice or as another kind of control', async () => {
      const detail = await parsePersonalModalHtml(
        SYNTHETIC_MODAL_HTML.replace(
          '<input type="text" name="inputSoi" value="ซอย 1">',
          '<textarea name="inputSoi">ซอย 1</textarea>',
        ).replace('</form>', '<input type="text" name="inputAddress" value="99/9"></form>'),
      );
      expect(detail).toMatchObject({ soi: 'ซอย 1', address: '10/1' });
      expect(detail.sourceFields.inputAddress).toBe('99/9');
    });

    it('reads tags the way a browser does', async () => {
      const { sourceFields } = await parseWith(`
        <input name=bare value=abc>
        <input data-name="wrong" name="right" data-value="wrong" value="a > b">
        <input type="checkbox" name="untickedBox" value="is checked here">
        <input name="stray" value="x"" readonly>`);
      expect(sourceFields).toMatchObject({
        bare: 'abc',
        right: 'a > b',
        untickedBox: '',
        stray: 'x',
      });
    });

    it('counts a change of any stored field, but not of the session', async () => {
      const hashOf = async (from: string, to: string) =>
        (
          await parsePersonalModalHtml(
            SYNTHETIC_MODAL_HTML.replace(
              '</form>',
              `${OTHER_KNOWN_FIELDS}<input name="newText" value="เดิม"></form>`,
            ).replace(from, to),
          )
        ).detailHash;
      const before = await hashOf('', '');

      expect(await hashOf('synthetic-csrf-token', 'another-token')).toBe(before);
      expect(await hashOf('value="4321"', 'value="8765"')).toBe(before);
      const changes: Array<[string, string]> = [
        ['value="12345"', 'value="12346"'],
        ['value="005" selected', 'value="006" selected'],
        ['540602-บ้านกลาง', '540699-บ้านกลาง'],
        ['value="เดิม"', 'value="ใหม่"'],
        ['value="หนึ่ง"', 'value="สอง"'],
      ];
      for (const [from, to] of changes) expect(await hashOf(from, to), from).not.toBe(before);
    });
  });

  it('keeps a list cell that the code does not know, and counts it as a change (#190)', async () => {
    const row = (...added: string[]) => [
      '1-2345-6789X-XX-X',
      ...['นาง', 'ทด**', 'หนึ**', 'บ้านกลาง', 'สอง', 'แพร่'],
      '<button data-id="990001" data-cid="1234567890123">รายละเอียด</button>',
      'ดำเนินการแล้ว',
      '<button data-id="990001" data-cid="1234567890123">ลบ</button>',
      ...added,
    ];
    const parse = async (cells: string[]) =>
      (await parsePersonalListResponse({ recordsTotal: 1, data: [cells] })).rows[0]!;

    const known = await parse(row());
    const added = await parse(row('<span>ค่าใหม่</span>', ''));

    expect(known.sourceFields).toEqual({});
    // Must not change with the release: a new list hash sends everybody back for their details
    expect(known.listHash).toBe('6fd09327c72da23b01a23fc3e0a3941c53a6102f3d1b33ac0e9af492f0e57950');
    expect(added.sourceFields).toEqual({ 'คอลัมน์ที่ 11': 'ค่าใหม่' });
    expect(added.listHash).not.toBe(known.listHash);

    // Without text, the cell itself is what the source sent
    const button = '<button data-extra="55"></button>';
    expect((await parse(row(button))).sourceFields).toEqual({ 'คอลัมน์ที่ 11': button });

    const otherId = row().map((cell) => cell.replace('1234567890123', 'G-12345'));
    otherId[0] = 'G-12***';
    expect((await parse(otherId)).sourceFields).toEqual({
      'คอลัมน์ที่ 1': 'G-12***',
      'data-cid': 'G-12345',
    });

    const withId = row();
    withId[8] = 'ซ้ำกับ 1111111111111';
    const cut = await parse(withId);
    expect(cut.listStatus).toBe('ซ้ำกับ 11111111XXXXX');
    expect(cut.sourceFields).toEqual({ 'คอลัมน์ที่ 9': 'ซ้ำกับ 1111111111111' });
  });

  it('fails closed when modalPersonal HTML does not contain the expected form', async () => {
    await expect(
      parsePersonalModalHtml('<html><body>Login required</body></html>'),
    ).rejects.toThrow(/formPersonal/);
  });
});
