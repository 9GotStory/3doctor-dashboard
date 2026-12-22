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

  it('fails closed when modalPersonal HTML does not contain the expected form', async () => {
    await expect(
      parsePersonalModalHtml('<html><body>Login required</body></html>'),
    ).rejects.toThrow(/formPersonal/);
  });
});
