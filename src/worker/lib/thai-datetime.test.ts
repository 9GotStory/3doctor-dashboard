import { describe, expect, it } from 'vitest';
import { formatThaiDateTimeMinute, formatThaiDateTimeSecond } from '../repositories/sync';
import { latestSyncDateTime, parseSyncDateTime } from './thai-datetime';

describe('sync date-time text (#78)', () => {
  it('reads back what sync writes, and ISO 8601', () => {
    const ms = Date.parse('2027-01-01T08:04:05+07:00');
    expect(parseSyncDateTime(formatThaiDateTimeSecond(ms))).toBe(ms);
    expect(parseSyncDateTime(formatThaiDateTimeMinute(ms))).toBe(ms - 5000);
    expect(parseSyncDateTime('2027-01-01T01:04:05Z')).toBe(ms);
    expect(parseSyncDateTime('-')).toBeNull();
  });

  it('picks the latest by calendar order, whatever the input order', () => {
    const dates = ['31/12/2569 08:03', '01/01/2570 08:04', '15/11/2569 23:59'];
    expect(latestSyncDateTime(dates)).toBe('01/01/2570 08:04');
    expect(latestSyncDateTime(dates.toReversed())).toBe('01/01/2570 08:04');
  });

  it('skips values without a date', () => {
    expect(latestSyncDateTime(['-', '', null, undefined, '02/10/2569 08:00'])).toBe(
      '02/10/2569 08:00',
    );
    expect(latestSyncDateTime(['-', null])).toBe('-');
    expect(latestSyncDateTime([])).toBe('-');
  });
});
