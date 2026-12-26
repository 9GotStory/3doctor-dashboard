import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, X } from 'lucide-react';
import { toast } from 'sonner';
import { keepWords } from '@/features/overview/format';
import { BUTTON } from '@/features/report/list-parts';
import { formatUnitName } from '@/lib/unit';
import type { PersonalDetailResponse } from '@/types/api';
import { describeAge, nameOf, PENDING } from './people';
import { personalDetailQueryOptions } from './queries';
import { NO_UNIT_NAME } from './vulnerable';

const UNKNOWN = 'ไม่มีข้อมูล';

const THAI_MONTHS: Readonly<Record<string, string>> = {
  '01': 'ม.ค.',
  '02': 'ก.พ.',
  '03': 'มี.ค.',
  '04': 'เม.ย.',
  '05': 'พ.ค.',
  '06': 'มิ.ย.',
  '07': 'ก.ค.',
  '08': 'ส.ค.',
  '09': 'ก.ย.',
  '10': 'ต.ค.',
  '11': 'พ.ย.',
  '12': 'ธ.ค.',
};

function formatThaiBirthDate(day: string, month: string, yearBe: string): string {
  const parts: string[] = [];
  if (day) parts.push(day);
  if (month) parts.push(THAI_MONTHS[month] ?? month);
  if (yearBe) parts.push(`พ.ศ. ${yearBe}`);
  return parts.join(' ') || UNKNOWN;
}

function formatFullAddress(opts: {
  address: string;
  moo: string;
  soi: string;
  road: string;
  tambon: string;
  amphoe: string;
  changwat: string;
}): string {
  const parts: string[] = [];
  if (opts.address) parts.push(`บ้านเลขที่ ${opts.address}`);
  if (opts.moo) parts.push(`หมู่ที่ ${opts.moo.replace(/^0+(?=\d)/, '')}`);
  if (opts.soi) parts.push(`ซอย ${opts.soi}`);
  if (opts.road) parts.push(`ถนน ${opts.road}`);
  if (opts.tambon) parts.push(`ต.${opts.tambon}`);
  if (opts.amphoe) parts.push(`อ.${opts.amphoe}`);
  if (opts.changwat) parts.push(`จ.${opts.changwat}`);
  return parts.join(' ') || UNKNOWN;
}

function formatBangkokDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function CopyCidButton({ value, of }: { value: string; of: string }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`คัดลอกเลขประจำตัวประชาชนของ${of}แล้ว`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('คัดลอกไม่สำเร็จ');
    }
  }

  const Icon = copied ? Check : Copy;
  return (
    <button type="button" onClick={() => void handleCopy()} className={BUTTON}>
      <Icon className="size-4" aria-hidden="true" />
      {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
      <span className="sr-only">เลขประจำตัวประชาชนของ{of}</span>
    </button>
  );
}

function Section({
  title,
  columns = 'sm:grid-cols-2',
  children,
}: {
  title: string;
  columns?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-xl border border-kram-rule p-4">
      <h3 id={id} className="text-base font-semibold">
        {keepWords(title)}
      </h3>
      <dl className={`mt-2 grid gap-x-6 gap-y-3 ${columns}`}>{children}</dl>
    </section>
  );
}

function Fact({
  label,
  isWide = false,
  children,
}: {
  label: string;
  isWide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={isWide ? 'sm:col-span-2' : ''}>
      <dt className="text-sm text-kram-soft">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  );
}

function CidFact({
  label = 'เลขประจำตัวประชาชน',
  isWide,
  value,
  masked = '',
  of,
}: {
  label?: string;
  isWide?: boolean;
  value: string;
  masked?: string;
  of: string;
}) {
  return (
    <Fact label={label} isWide={isWide}>
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{value || masked || UNKNOWN}</span>
        <CopyCidButton value={value} of={of} />
      </span>
    </Fact>
  );
}

function UnitFact({ person }: { person: PersonalDetailResponse }) {
  const { unitKey, unitName, unitFromVillage, hospcode } = person;
  return (
    <Fact label="หน่วยบริการ">
      <span className="font-semibold">
        {unitKey ? `${formatUnitName(unitName)} (${unitKey})` : NO_UNIT_NAME}
      </span>
      {unitFromVillage && !hospcode && (
        <span className="block text-sm text-kram-soft">
          {keepWords('จัดตามหมู่บ้าน เพราะทะเบียนไม่มีรหัสหน่วยบริการ')}
        </span>
      )}
      {hospcode && hospcode !== unitKey && (
        <span className="block text-sm text-kram-soft">
          {unitFromVillage && 'จัดตามหมู่บ้าน '}รหัสหน่วยบริการในทะเบียนคือ {hospcode}
        </span>
      )}
    </Fact>
  );
}

function PersonDetail({ person }: { person: PersonalDetailResponse }) {
  const unset = person.detailSyncedAt ? 'ยังไม่ระบุ' : PENDING;
  const doctors = [
    { title: 'หมอคนที่ 1 (อสม.)', name: person.doctor1Name, tel: person.doctor1Tel },
    { title: 'หมอคนที่ 2 (รพ.สต.)', name: person.doctor2Name, tel: person.doctor2Tel },
    { title: 'หมอคนที่ 3 (รพ.)', name: person.doctor3Name, tel: person.doctor3Tel },
  ];
  return (
    <>
      {!person.isActive && (
        <p className="rounded-lg bg-kram-wash px-3 py-2">{keepWords('ไม่พบผู้นี้ในระบบ 3 หมอแล้ว')}</p>
      )}
      {!person.detailSyncedAt && (
        <p className="rounded-lg bg-kram-wash px-3 py-2">
          {keepWords('รอดึงรายละเอียดของผู้นี้จากระบบ 3 หมอ ข้อมูลที่แสดงจึงอาจยังไม่ครบหรือไม่เป็นปัจจุบัน')}
        </p>
      )}
      <Section title="ข้อมูลส่วนบุคคล">
        <UnitFact person={person} />
        <CidFact value={person.cid} masked={person.cidMasked} of="ผู้นี้" />
        <Fact label="เพศ">{person.sex || UNKNOWN}</Fact>
        <Fact label="อายุ">{describeAge(person.age)}</Fact>
        <Fact label="วันเดือนปีเกิด">
          {formatThaiBirthDate(person.birthDay, person.birthMonth, person.birthYearBe)}
        </Fact>
        <Fact label="เบอร์โทรศัพท์">{person.telephone || UNKNOWN}</Fact>
        <Fact label="ที่อยู่" isWide>
          {formatFullAddress(person)}
        </Fact>
        <Fact label="สถานะในระบบ 3 หมอ">{person.listStatus || UNKNOWN}</Fact>
      </Section>
      <Section title="3 หมอ" columns="sm:grid-cols-3">
        {doctors.map(({ title, name, tel }) => (
          <Fact key={title} label={title}>
            <span className="font-semibold">
              {name || (person.detailSyncedAt ? 'ยังไม่มี' : PENDING)}
            </span>
            <span className="block">โทร. {tel || UNKNOWN}</span>
          </Fact>
        ))}
        {person.doctor1Cid && (
          <CidFact
            label="เลขประจำตัวประชาชนของหมอคนที่ 1"
            isWide
            value={person.doctor1Cid}
            of="หมอคนที่ 1"
          />
        )}
      </Section>
      <Section title="กลุ่มและโรคประจำตัวที่บันทึกไว้">
        <Fact label="กลุ่มของผู้สูงอายุ">{person.elderlyGroup || unset}</Fact>
        <Fact label="สถานะ อสค.">{person.oskStatus || unset}</Fact>
        <Fact label="โรคประจำตัว" isWide>
          {person.diseases.length > 0 ? (
            <ul>
              {person.diseases.map((disease) => (
                <li key={disease}>{keepWords(disease)}</li>
              ))}
            </ul>
          ) : (
            UNKNOWN
          )}
        </Fact>
      </Section>
    </>
  );
}

export function PersonalDetailModal({
  personalId,
  onClose,
}: {
  personalId: string | null;
  onClose: () => void;
}) {
  const { data, isPending, isError, error } = useQuery(personalDetailQueryOptions(personalId));
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!personalId) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [personalId, onClose]);

  if (!personalId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="personal-detail-modal-title"
        className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white text-[15px] text-kram-ink"
      >
        <div className="flex items-start justify-between gap-3 border-b border-kram-rule px-5 py-4">
          <div className="min-w-0">
            <h2 id="personal-detail-modal-title" className="break-words text-xl font-semibold">
              {isPending ? 'กำลังโหลดข้อมูล…' : data ? nameOf(data) : 'เปิดรายละเอียดไม่สำเร็จ'}
            </h2>
            <p className="text-sm text-kram-soft">
              รายละเอียดในทะเบียน อ่านได้อย่างเดียว รหัส {personalId}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างรายละเอียด"
            className="grid size-10 flex-none place-items-center rounded-lg hover:bg-kram-wash focus-visible:outline-2 focus-visible:outline-kram-fill"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* Reachable by keyboard, so that it can be scrolled */}
        <div
          tabIndex={0}
          role="region"
          aria-label="รายละเอียด"
          className="space-y-4 overflow-y-auto overscroll-contain p-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill"
        >
          {isPending && (
            <p role="status" className="py-12 text-center text-kram-soft">
              กำลังโหลดรายละเอียด…
            </p>
          )}
          {isError && (
            <p role="alert" className="py-6 text-center">
              โหลดรายละเอียดไม่สำเร็จ: {error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ'}
            </p>
          )}
          {data && <PersonDetail person={data} />}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-kram-rule px-5 py-3">
          <p className="text-sm text-kram-soft">
            {data?.detailSyncedAt &&
              `รายละเอียดล่าสุดเมื่อ ${formatBangkokDateTime(data.detailSyncedAt)}`}
          </p>
          <button type="button" onClick={onClose} className={BUTTON}>
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
}
