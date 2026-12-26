import { formatCount, formatShortPercent, keepWords } from '@/features/overview/format';
import { HeatCell, HeatScale } from '@/features/report/heat-cell';
import { SegmentedBar } from '@/features/report/segmented-bar';
import type { PersonalDoctorsResponse } from '@/types/api';
import { countDoctorGaps, DOCTORS, getGapRows, type GapRow } from '../doctors';
import type { ListFilters } from '../vulnerable';
import { DOCTOR_GAP_COLORS } from './chart-colors';

const SEGMENTS = [
  ['complete', 'มีหมอครบ'],
  ['only2', 'ขาดเฉพาะหมอคนที่ 2 (รพ.สต.)'],
  ['only3', 'ขาดเฉพาะหมอคนที่ 3 (รพ.)'],
  ['both2And3', 'ขาดทั้งหมอ รพ.สต. และ รพ.'],
  ['noDoctor1', 'ขาดหมอคนที่ 1 (อสม.)'],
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
                    label={`${row.name} ยังไม่มีหมอคนที่ ${doctor.no} ${percent === null ? '' : `${figure} `}จำนวน ${formatCount(missing)} จาก ${formatCount(row.people)} คน`}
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
  const all = `ประชากรในทะเบียน ${formatCount(data.people)} คน`;
  return (
    <section aria-labelledby="doctor-gap-heading">
      <h2 id="doctor-gap-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('ประชากรที่มีหมอครบ 3 คน')}
      </h2>
      {gaps.complete === data.people ? (
        <p className="mt-1">{keepWords(`${all} มีหมอครบ 3 คน${data.people > 1 ? 'ทุกคน' : ''}`)}</p>
      ) : (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
          <SegmentedBar
            title={all}
            segments={SEGMENTS.map(([key, label]) => ({
              label,
              count: gaps[key],
              color: DOCTOR_GAP_COLORS[key],
            }))}
          />
          <div className="mb-3 mt-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <h3 className="text-[17px] font-semibold">
              {keepWords('ประชากรที่ยังไม่มีหมอ รายหน่วยบริการ')}
            </h3>
            <HeatScale label="ยังไม่มีหมอ (%)" scale={100} />
          </div>
          <GapTable rows={rows} onOpenList={onOpenList} />
        </div>
      )}
    </section>
  );
}
