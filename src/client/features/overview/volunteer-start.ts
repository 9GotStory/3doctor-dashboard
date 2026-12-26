import type {
  UnitVolunteersResponse,
  VolunteersStarted,
  VolunteersStartedResponse,
} from '@/types/api';
import { describeShare, formatCount } from './format';

export type StartUnit = VolunteersStartedResponse['units'][number];
export type UnitVolunteer = NonNullable<UnitVolunteersResponse['volunteers']>[number];

/** What the reader chose on the list of อสม. of one service unit. */
export interface VolunteerListView {
  /** The year, unit and tambons it was chosen for; it is not meant for others. */
  area: string;
  /** Jobs started; `null` = everyone. */
  jobs: number | null;
  /** As typed. It can be a name, so it never enters the URL (ADR-0014). */
  search: string;
  page: number;
}

/** The list of อสม., as the page keeps it while the people of one of them are open. */
export interface VolunteerListState {
  view: VolunteerListView | null;
  onChange: (view: VolunteerListView) => void;
  onOpenPeople: (unitCode: string, screenerHash: string) => void;
}

/** Service units listed before the rest is asked for. */
export const UNITS_SHOWN = 8;

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export const countVolunteers = ({ volunteers }: VolunteersStarted) => sum(volunteers);
export const countWaiting = ({ waiting, waitingUnmatched }: VolunteersStarted) =>
  sum(waiting) + waitingUnmatched;

/** Words that change once the fiscal year has ended. */
export function startWords(isRunning: boolean) {
  const notScreened = isRunning ? 'รอคัดกรอง' : 'ไม่ได้คัดกรอง';
  return {
    notStarted: isRunning ? 'ยังไม่เริ่ม' : 'ไม่ได้เริ่ม',
    notScreened,
    waiting: `ผู้สูงอายุที่${notScreened}`,
    perVillage: isRunning ? 'ผู้รอคัดกรองรายหมู่บ้าน' : 'ผู้ที่ไม่ได้คัดกรองของแต่ละหมู่บ้าน',
  };
}

/** The people of a unit who wait with other อสม., and อสม. who have started all three. */
export const REST_COLOR = '#d5dcf1';

/** Parts of both bars, by the number of jobs started; the last one is of the people waiting only. */
export const startSteps = (isRunning: boolean) => [
  { key: 'none', short: startWords(isRunning).notStarted, color: 'var(--color-kram-fill)' },
  { key: 'one', short: 'เริ่มแล้ว 1 งาน', color: '#8798d6' },
  { key: 'two', short: 'เริ่มแล้ว 2 งาน', color: '#b4c0e6' },
  { key: 'three', short: 'เริ่มครบ 3 งาน', color: REST_COLOR },
  {
    key: 'unmatched',
    short: 'จับคู่ อสม. ไม่ได้',
    color: 'repeating-linear-gradient(135deg, #fff 0 4px, #bfc8db 4px 6px)',
  },
];

/** The people waiting who are in no part of an อสม. */
export const describeUnmatched = (people: number, isRunning: boolean) =>
  `${startWords(isRunning).waiting} ${formatCount(people)} คนจับคู่กับ อสม. ไม่ได้`;

export function describeStart(figures: VolunteersStarted, isRunning: boolean): string {
  const { notStarted, waiting } = startWords(isRunning);
  const all = countVolunteers(figures);
  const [none, , , allThree] = figures.volunteers;
  if (none === 0) {
    return `อสม. ทั้ง ${formatCount(all)} คน เริ่ม${allThree === all ? 'ครบ 3 งานแล้ว' : 'แล้วอย่างน้อย 1 งาน'}`;
  }
  const who =
    none === all ? `ทั้ง ${formatCount(all)}` : `${formatCount(none)} จาก ${formatCount(all)}`;
  const held = figures.waiting[0];
  const share =
    held > 0 ? ` และดูแล${describeShare((held / countWaiting(figures)) * 100)} ของ${waiting}` : '';
  return `อสม. ${who} คน ${notStarted}ทั้ง 3 งาน${share}`;
}

/** Most people waiting with อสม. who have started none first, then most of those อสม. */
export function sortStartUnits(units: readonly StartUnit[]): StartUnit[] {
  return units.toSorted((a, b) => b.waiting[0] - a.waiting[0] || b.volunteers[0] - a.volunteers[0]);
}
