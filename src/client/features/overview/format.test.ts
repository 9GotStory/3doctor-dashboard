import { describe, expect, it } from 'vitest';
import {
  describeDataDates,
  formatDataDateTime,
  formatShortPercent,
  joinThaiList,
  keepWords,
} from './format';

describe('formatShortPercent', () => {
  it('never rounds an unfinished job to 100% or a started one to 0%', () => {
    expect(formatShortPercent(46.4)).toBe('46%');
    expect(formatShortPercent(0)).toBe('0%');
    expect(formatShortPercent(0.3)).toBe('<1%');
    expect(formatShortPercent(99.7)).toBe('>99%');
    expect(formatShortPercent(100)).toBe('100%');
  });
});

describe('joinThaiList', () => {
  it.each([
    [[], ''],
    [['ก'], 'ก'],
    [['เยี่ยมบ้าน', 'ร่วมรณรงค์'], 'เยี่ยมบ้านและร่วมรณรงค์'],
    [['ก', 'ข', 'ค'], 'ก ข และค'],
    [['ต.บ้านกลาง', 'ต.บ้านหนุน'], 'ต.บ้านกลาง และ ต.บ้านหนุน'],
    [['งานนับคาร์บ', 'งาน 5 บทบาท NCDs'], 'งานนับคาร์บ และงาน 5 บทบาท NCDs'],
  ])('joins %j', (items, text) => {
    expect(joinThaiList(items)).toBe(text);
  });
});

describe('data dates', () => {
  it('writes the stored Thai date and time in words', () => {
    expect(formatDataDateTime('24/12/2569 14:41:09')).toBe('24 ธ.ค. 2569 เวลา 14.41 น.');
    expect(formatDataDateTime('2026-12-24T07:41:00Z')).toBe('24 ธ.ค. 2569 เวลา 14.41 น.');
    expect(formatDataDateTime('-')).toBeNull();
  });

  it('says nothing more when every module is as new as the latest', () => {
    const day = '24/12/2569 08:0';
    expect(
      describeDataDates(
        {
          ncds: `${day}1`,
          carb: `${day}2`,
          elderlyWait: `${day}3`,
          elderlyOk: `${day}4`,
        },
        `${day}4`,
      ),
    ).toEqual([]);
  });

  it('names modules that are older or missing', () => {
    expect(
      describeDataDates(
        {
          ncds: '20/12/2569 08:01',
          carb: null,
          elderlyWait: null,
          elderlyOk: '24/12/2569 08:04',
        },
        '24/12/2569 08:04',
      ),
    ).toEqual([
      'ข้อมูล 5 บทบาท NCDs เป็นของวันที่ 20 ธ.ค. 2569',
      'ยังไม่มีข้อมูลนับคาร์บและผู้สูงอายุที่รอคัดกรองในปีงบประมาณนี้',
    ]);
  });
});

describe('keepWords', () => {
  it('joins compounds, and a head count with its classifier, without changing the words', () => {
    const text =
      'ปีงบประมาณ 2570 คัดกรองและนับคาร์บให้ประชาชน 1,234 คน คิดเป็นร้อยละ 5.0 ใกล้เคียงกับปีก่อน ผู้ป่วยในทะเบียน 3 หมอ';
    const kept = keepWords(text);
    for (const pair of ['1,234\u00a0คน', 'ละ\u00a05.0', '3\u00a0หมอ']) expect(kept).toContain(pair);
    for (const pair of [
      'ปี\u2060งบ\u2060ประมาณ',
      'คัด\u2060กรอง',
      'นับ\u2060คาร์บ',
      'ร้อย\u2060ละ',
      'ใกล้\u2060เคียง',
      'ปี\u2060ก่อน',
      'ผู้\u2060ป่วย',
    ]) {
      expect(kept).toContain(pair);
    }
    expect(kept.replaceAll('\u2060', '').replaceAll('\u00a0', ' ')).toBe(text);
  });
});
