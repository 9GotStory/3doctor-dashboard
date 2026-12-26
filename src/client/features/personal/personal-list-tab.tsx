import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { keepWords } from '@/features/overview/format';
import { DataNotes } from '@/features/report/data-notes';
import {
  BUTTON,
  DownloadButton,
  DownloadError,
  LIST_FRAME,
  ListTable,
  Pager,
  RowTitle,
  type Column,
} from '@/features/report/list-parts';
import { useDownload } from '@/features/report/use-download';
import { api, ApiError } from '@/lib/api';
import { downloadWorkbook, formatLocalDate } from '@/lib/excel';
import { formatUnitName } from '@/lib/unit';
import type { PersonalListItem, PersonalSummaryResponse } from '@/types/api';
import { ListFilterForm } from './components/list-filters';
import { describeResult } from './filters';
import { getRegistryNotes } from './notes';
import {
  describeDependency,
  describeDoctors,
  describeSexAndAge,
  describeVolunteer,
  nameOf,
  PENDING,
} from './people';
import { PersonalDetailModal } from './personal-detail-modal';
import { personalListQueryOptions, toListParams } from './queries';
import { buildTotalsSheets } from './totals-file';
import { useSearchText } from './use-search-text';
import { hasFilters, type PersonalFilters } from './view';
import { nameVillage, NO_UNIT_NAME, type ListFilters } from './vulnerable';

const NOTE = 'block text-sm text-kram-soft';

const getColumns = (
  onOpen: (personalId: string) => void,
): readonly [Column<PersonalListItem>, ...Column<PersonalListItem>[]] => [
  {
    name: 'ชื่อและเลขประจำตัวประชาชน',
    cell: (person) => (
      <>
        <RowTitle name={nameOf(person)} note={person.cidMasked || 'ไม่มีเลขประจำตัวประชาชน'} />
        {!person.detailSynced && <span className={NOTE}>{PENDING}</span>}
        {!person.isActive && <span className={NOTE}>{keepWords('ไม่พบในระบบ 3 หมอแล้ว')}</span>}
      </>
    ),
  },
  { name: 'เพศและอายุ', cell: (person) => keepWords(describeSexAndAge(person)) },
  {
    name: 'หมู่บ้านและหน่วยบริการ',
    cell: (person) => (
      <>
        {nameVillage(person, true)}
        <span className={NOTE}>
          {person.unitKey ? formatUnitName(person.unitName) : NO_UNIT_NAME}
          {person.unitFromVillage && (
            <>
              {' '}
              <span className="inline-block">(จัดตามหมู่บ้าน)</span>
            </>
          )}
        </span>
      </>
    ),
  },
  { name: 'กลุ่มของผู้สูงอายุ', cell: (person) => keepWords(describeDependency(person)) },
  { name: '3 หมอ', cell: (person) => keepWords(describeDoctors(person)) },
  { name: 'หมอคนที่ 1 (อสม.)', cell: describeVolunteer },
  {
    name: 'รายละเอียด',
    isPlain: true,
    cell: (person) => (
      <button type="button" className={BUTTON} onClick={() => onOpen(person.personalId)}>
        ดูรายละเอียด <span className="sr-only">ของ {nameOf(person)}</span>
      </button>
    ),
  },
];

/** The people of the registry that the filters leave, fifty at a time. */
export function PersonalListTab({
  filters,
  summary,
  onChange,
  onSearch,
  onPageChange,
  onClear,
}: {
  filters: PersonalFilters;
  summary: PersonalSummaryResponse | undefined;
  onChange: (change: ListFilters) => void;
  onSearch: (text: string) => void;
  onPageChange: (page: number) => void;
  onClear: () => void;
}) {
  const [selectedPersonalId, setSelectedPersonalId] = useState<string | null>(null);
  const [searchText, setSearchText] = useSearchText(filters.search);
  const unitRef = useRef<HTMLSelectElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const download = useDownload();
  const { data, error, isPlaceholderData, refetch } = useQuery(personalListQueryOptions(filters));
  const units = summary?.hospcodes ?? [];
  const isFiltered = hasFilters(filters) || filters.search !== '';

  return (
    <section aria-labelledby="registry-list-heading" className="space-y-4">
      <div>
        <h2 id="registry-list-heading" className="text-xl font-semibold lg:text-2xl">
          ทะเบียนรายชื่อ
        </h2>
        <p className="mt-1 max-w-[90ch]">
          {keepWords(
            'ใช้ค้นหาบุคคลและกรองรายชื่อตามกลุ่ม เลขประจำตัวประชาชนในรายชื่อปิดบังไว้บางส่วน กด “ดูรายละเอียด” เพื่อดูเลขเต็ม ซึ่งระบบจะบันทึกการเปิดดูทุกครั้ง',
          )}
        </p>
      </div>
      <ListFilterForm
        filters={filters}
        summary={summary}
        unitRef={unitRef}
        searchText={searchText}
        onSearchTextChange={setSearchText}
        onChange={onChange}
        onSearch={onSearch}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p
          ref={resultRef}
          tabIndex={-1}
          aria-live="polite"
          className="max-w-[90ch] text-[17px] outline-none"
        >
          {data && !isPlaceholderData
            ? keepWords(describeResult(data.total, filters, units))
            : !error && 'กำลังโหลดรายชื่อ…'}
        </p>
        <div className="flex flex-wrap gap-2">
          {isFiltered && (
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                // The pressed button leaves the page with the filters
                unitRef.current?.focus();
                // Also text that was typed and never searched for
                setSearchText('');
                onClear();
              }}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              ล้างตัวกรอง
            </button>
          )}
          <DownloadButton
            isBusy={download.busy !== null}
            disabled={
              data === undefined || data.total === 0 || isPlaceholderData || download.busy !== null
            }
            onClick={() =>
              void download.run('totals', async () => {
                const totals = await api.getPersonalTotals(toListParams(filters));
                await downloadWorkbook(
                  buildTotalsSheets(totals, filters, units),
                  `personal_list_summary_${formatLocalDate()}.xlsx`,
                );
              })
            }
          >
            ดาวน์โหลดสรุปยอดเป็น Excel
          </DownloadButton>
        </div>
      </div>
      <DownloadError message={download.error} />
      {data ? (
        <>
          <div
            aria-busy={isPlaceholderData}
            className={`${LIST_FRAME} ${isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {data.records.length > 0 ? (
              <ListTable
                caption="รายชื่อประชากรในทะเบียน"
                columns={getColumns(setSelectedPersonalId)}
                rows={data.records}
                getKey={(person) => person.personalId}
              />
            ) : (
              <p className="px-4 py-10 text-center text-kram-soft">
                {keepWords(
                  isFiltered
                    ? 'โปรดเลิกใช้ตัวกรองบางข้อ หรือตรวจสอบคำค้น'
                    : 'ยังไม่มีรายชื่อในทะเบียน รายชื่อจะแสดงหลังจากระบบดึงข้อมูลแล้ว',
                )}
              </p>
            )}
            <Pager
              page={data.page}
              pages={data.pages}
              isLoading={isPlaceholderData}
              onChange={onPageChange}
            />
          </div>
          <DataNotes
            notes={[
              ...getRegistryNotes(data.ageYear),
              '“จัดตามหมู่บ้าน” หมายถึงทะเบียนไม่มีรหัสหน่วยบริการของผู้นั้น หรือมีรหัสไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้าน หน้านี้จึงใช้หน่วยบริการที่ดูแลหมู่บ้าน',
              'อยู่คนเดียวตามทะเบียน หมายถึงไม่มีผู้อื่นในทะเบียนที่อยู่บ้านเลขที่และหมู่บ้านเดียวกัน ในความเป็นจริงอาจมีผู้อื่นอยู่ด้วย',
              'ไฟล์สรุปยอดมีเฉพาะจำนวนคนรายหน่วยบริการและรายหมู่บ้านตามตัวกรองที่ใช้อยู่ ไม่มีชื่อ ที่อยู่ เบอร์โทรศัพท์ หรือเลขประจำตัวประชาชน',
            ]}
          />
        </>
      ) : error ? (
        <div
          role="alert"
          className="rounded-xl border border-kram-rule bg-white px-5 py-9 text-center"
        >
          <p>
            {error instanceof ApiError && error.status === 400
              ? keepWords('ลิงก์นี้มีตัวกรองที่ระบบไม่รู้จัก กรุณากด “ล้างตัวกรอง” แล้วเลือกใหม่')
              : error.message || 'โหลดรายชื่อไม่สำเร็จ'}
          </p>
          <button
            type="button"
            className={`mt-3 ${BUTTON}`}
            onClick={() => {
              // The pressed button leaves the page while the list loads
              resultRef.current?.focus();
              void refetch();
            }}
          >
            ลองใหม่
          </button>
        </div>
      ) : null}
      <PersonalDetailModal
        personalId={selectedPersonalId}
        onClose={() => setSelectedPersonalId(null)}
      />
    </section>
  );
}
