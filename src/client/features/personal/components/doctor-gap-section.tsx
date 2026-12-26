import { formatCount, formatShortPercent, keepWords } from '@/features/overview/format';
import { HeatCell, HeatScale } from '@/features/report/heat-cell';
import { SegmentedBar } from '@/features/report/segmented-bar';
import type { PersonalDoctorsResponse } from '@/types/api';
import { countDoctorGaps, describeDoctors, DOCTORS, getGapRows, type GapRow } from '../doctors';
import { SMALLEST_SHARE_BASE, type ListFilters } from '../vulnerable';
import { DOCTOR_GAP_COLORS } from './chart-colors';

const SEGMENTS = [
  ['complete', 'มีหมอครบ 3 คน'],
  ['only2', 'ยังไม่มีหมอคนที่ 2 เท่านั้น'],
  ['only3', 'ยังไม่มีหมอคนที่ 3 เท่านั้น'],
  ['both2And3', 'ยังไม่มีหมอคนที่ 2 และหมอคนที่ 3 ทั้งสองคน'],
  ['noDoctor1', 'ยังไม่มีหมอคนที่ 1 (อสม.)'],
] as const;

function GapTable({
  rows,
  onOpenList,
}: {
  rows: readonly GapRow[];
  onOpenList: (filters: ListFilters) => void;
}) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0.5">
      <caption className="sr-only">
        ร้อยละของประชากรในทะเบียนที่ยังไม่มีหมอแต่ละคน จำแนกตามหน่วยบริการ
      </caption>
      <thead>
        <tr className="align-bottom text-sm font-semibold leading-tight">
          <th scope="col" className="w-[38%] pb-1.5 pr-2 text-left lg:w-[230px]">
            หน่วยบริการ
          </th>
          {DOCTORS.map(({ no, who }) => (
            <th key={no} scope="col" className="px-0.5 pb-1.5">
              <span className="hidden lg:inline">ยังไม่มี</span>หมอคนที่&nbsp;{no}{' '}
              <span className="inline-block">({who})</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.code}>
            <th scope="row" className="py-0.5 pr-2 text-left text-[15px] font-normal leading-tight">
              {keepWords(row.name)}
              <span className="block text-sm text-kram-soft">
                {keepWords(`${formatCount(row.people)} คน`)}
              </span>
            </th>
            {row.cells.map(({ doctor, missing, percent, filters }) => {
              const people = `${formatCount(missing)} คน`;
              const figure = percent === null ? people : formatShortPercent(percent);
              return (
                <td key={doctor.no} className="h-12 p-0">
                  <HeatCell
                    figure={figure}
                    label={`${row.name} ยังไม่มีหมอคนที่ ${doctor.no} ${percent === null ? '' : `${figure} `}จำนวน ${people} จาก ${formatCount(row.people)} คน`}
                    percent={percent}
                    onOpen={missing > 0 ? () => onOpenList(filters) : undefined}
                  />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** How many people have three doctors, and in which units the others are. */
export function DoctorGapSection({
  data,
  onOpenList,
}: {
  data: PersonalDoctorsResponse;
  onOpenList: (filters: ListFilters) => void;
}) {
  const gaps = countDoctorGaps(data);
  const rows = getGapRows(data);
  const isComplete = gaps.complete === data.people;
  return (
    <section aria-labelledby="doctor-gap-heading">
      <h2 id="doctor-gap-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ประชากรมีหมอครบ 3 คนหรือไม่')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeDoctors(data))}</p>
      {!isComplete && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
          <SegmentedBar
            title="ประชากรในทะเบียน จำแนกตามหมอที่มี"
            segments={SEGMENTS.map(([key, label]) => ({
              label,
              count: gaps[key],
              color: DOCTOR_GAP_COLORS[key],
            }))}
          />
          <h3 className="mt-7 text-[17px] font-semibold">
            {keepWords('ร้อยละของประชากรในทะเบียนที่ยังไม่มีหมอแต่ละคน จำแนกตามหน่วยบริการ')}
          </h3>
          <div className="mb-3 mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
            <p className="max-w-[70ch] flex-1 basis-72 text-sm text-kram-soft">
              {keepWords('สียิ่งเข้มหมายถึงยังไม่มีหมอคนนั้นในสัดส่วนที่สูง กดที่ช่องเพื่อเปิดรายชื่อ')}
            </p>
            <HeatScale label="ยังไม่มีหมอร้อยละ" scale={100} />
          </div>
          <GapTable rows={rows} onOpenList={onOpenList} />
          {rows.some((row) => row.people < SMALLEST_SHARE_BASE) && (
            <p className="mt-3 text-sm text-kram-soft">
              {keepWords(
                `แถวที่มีประชากรไม่ถึง ${SMALLEST_SHARE_BASE} คนแสดงเป็นจำนวนคนและไม่ลงสี เพราะคนเพียงคนเดียวทำให้ร้อยละเปลี่ยนไปมาก`,
              )}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
