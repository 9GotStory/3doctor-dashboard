import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Check,
  Copy,
  HeartPulse,
  Home,
  Loader2,
  MapPin,
  Phone,
  Stethoscope,
  UserRound,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatUnitName } from '@/lib/unit';
import { personalDetailQueryOptions } from './queries';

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
  return parts.length > 0 ? parts.join(' ') : '—';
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
  if (opts.moo) parts.push(`หมู่ ${opts.moo}`);
  if (opts.soi) parts.push(`ซอย ${opts.soi}`);
  if (opts.road) parts.push(`ถนน ${opts.road}`);
  if (opts.tambon) parts.push(`ต.${opts.tambon}`);
  if (opts.amphoe) parts.push(`อ.${opts.amphoe}`);
  if (opts.changwat) parts.push(`จ.${opts.changwat}`);
  return parts.length > 0 ? parts.join(' ') : '—';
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

function CopyCidButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`คัดลอก${label}แล้ว`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('ไม่สามารถคัดลอกได้');
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => void handleCopy()}
      className="h-7 px-2 text-xs gap-1"
      aria-label={`คัดลอก${label}`}
    >
      {copied ? (
        <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
    </Button>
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

  const fullName = data
    ? [data.prefix, data.firstName, data.lastName].filter(Boolean).join(' ')
    : '';
  const unitDisplay = data
    ? data.unitKey
      ? `${formatUnitName(data.unitName)} (${data.unitKey})`
      : 'ยังระบุหน่วยบริการไม่ได้'
    : '';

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
        className="bg-card text-card-foreground border rounded-2xl shadow-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b bg-muted/30">
          <div className="min-w-0">
            <p className="text-xs font-mono text-primary font-semibold">
              รายละเอียดข้อมูลประชากร (อ่านอย่างเดียว) · ID {personalId}
            </p>
            <h2 id="personal-detail-modal-title" className="text-lg sm:text-xl font-bold truncate">
              {isPending ? 'กำลังโหลดข้อมูล…' : fullName || `รหัสประชากร ${personalId}`}
            </h2>
          </div>
          <Button
            ref={closeButtonRef}
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="ปิดหน้าต่างรายละเอียด"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="p-5 overflow-y-auto overscroll-contain space-y-5 text-sm">
          {isPending && (
            <div
              className="flex items-center justify-center gap-2 py-12 text-muted-foreground"
              aria-live="polite"
            >
              <Loader2
                className="size-5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>กำลังถอดรหัสและโหลดข้อมูล…</span>
            </div>
          )}

          {isError && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-destructive"
            >
              ไม่สามารถโหลดรายละเอียดได้: {error instanceof Error ? error.message : 'เกิดข้อผิดพลาด'}
            </div>
          )}

          {data && (
            <>
              {!data.detailSyncedAt && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                  รายนี้ยังไม่ได้ดึงข้อมูลรายละเอียดจาก 3หมอ (Stage 2) — แสดงเฉพาะข้อมูลเบื้องต้นจากรายการประชากร
                </div>
              )}

              {/* Section 1: Personal Profile & Service Unit */}
              <section className="space-y-3 rounded-xl border p-4 bg-background/60">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <UserRound className="size-4 text-primary" aria-hidden="true" />
                  <span>ข้อมูลส่วนบุคคลและสังกัดหน่วยบริการ</span>
                  {!data.isActive && (
                    <Badge className="bg-zinc-200 text-zinc-700 ml-auto">ไม่พบใน 3หมอแล้ว</Badge>
                  )}
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                  <div>
                    <dt className="text-xs text-muted-foreground flex items-center gap-1">
                      <Building2 className="size-3.5" aria-hidden="true" /> สังกัดหน่วยบริการ
                    </dt>
                    <dd className="font-medium mt-0.5">{unitDisplay}</dd>
                    {data.hospcode && data.hospcode !== data.unitKey && (
                      <dd className="text-xs text-muted-foreground">
                        รหัสหน่วยบริการในทะเบียน {data.hospcode}
                      </dd>
                    )}
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">เลขบัตรประชาชน (13 หลัก)</dt>
                    <dd className="font-mono font-semibold mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>{data.cid || data.cidMasked || '—'}</span>
                      <CopyCidButton value={data.cid} label="เลขบัตรประชาชน" />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">เพศ</dt>
                    <dd className="mt-0.5">{data.sex || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">วันเดือนปีเกิด</dt>
                    <dd className="mt-0.5">
                      {formatThaiBirthDate(data.birthDay, data.birthMonth, data.birthYearBe)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground flex items-center gap-1">
                      <Phone className="size-3.5" aria-hidden="true" /> เบอร์โทรศัพท์
                    </dt>
                    <dd className="font-mono mt-0.5">{data.telephone || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">สถานะในระบบ 3หมอ</dt>
                    <dd className="mt-0.5">{data.listStatus || '—'}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground flex items-center gap-1">
                      <MapPin className="size-3.5" aria-hidden="true" /> ที่อยู่
                    </dt>
                    <dd className="mt-0.5">
                      {formatFullAddress({
                        address: data.address,
                        moo: data.moo,
                        soi: data.soi,
                        road: data.road,
                        tambon: data.tambon,
                        amphoe: data.amphoe,
                        changwat: data.changwat,
                      })}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Section 2: 3 Doctors */}
              <section className="space-y-3 rounded-xl border p-4 bg-background/60">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Stethoscope className="size-4 text-primary" aria-hidden="true" />
                  <span>ข้อมูล 3 หมอ</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="rounded-lg border bg-card p-3 space-y-1">
                    <div className="text-xs font-semibold text-primary">หมอคนที่ 1 — อสม.</div>
                    <div className="font-medium">{data.doctor1Name || '—'}</div>
                    <div className="text-xs text-muted-foreground font-mono">
                      โทร: {data.doctor1Tel || '—'}
                    </div>
                    {data.doctor1Cid && (
                      <div className="text-xs text-muted-foreground font-mono flex items-center gap-1 flex-wrap pt-0.5">
                        <span>CID: {data.doctor1Cid}</span>
                        <CopyCidButton value={data.doctor1Cid} label="เลขบัตรฯ อสม." />
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border bg-card p-3 space-y-1">
                    <div className="text-xs font-semibold text-primary">หมอคนที่ 2 — รพ.สต.</div>
                    <div className="font-medium">{data.doctor2Name || '—'}</div>
                    <div className="text-xs text-muted-foreground font-mono">
                      โทร: {data.doctor2Tel || '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border bg-card p-3 space-y-1">
                    <div className="text-xs font-semibold text-primary">หมอคนที่ 3 — รพ.</div>
                    <div className="font-medium">{data.doctor3Name || '—'}</div>
                    <div className="text-xs text-muted-foreground font-mono">
                      โทร: {data.doctor3Tel || '—'}
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 3: Elderly Group, OSK Status, 7 Diseases */}
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border p-4 bg-background/60 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <HeartPulse className="size-4 text-primary" aria-hidden="true" />
                    <span>กลุ่มผู้สูงอายุ</span>
                  </div>
                  <div>
                    <Badge variant="secondary">{data.elderlyGroup || 'ยังไม่ระบุ'}</Badge>
                  </div>
                </div>

                <div className="rounded-xl border p-4 bg-background/60 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <Home className="size-4 text-primary" aria-hidden="true" />
                    <span>สถานะ อสค.</span>
                  </div>
                  <div>
                    <Badge
                      className={
                        data.oskStatus === 'เป็นสมาชิก'
                          ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100'
                          : 'bg-secondary text-secondary-foreground'
                      }
                    >
                      {data.oskStatus || 'ยังไม่ระบุ'}
                    </Badge>
                  </div>
                </div>

                <div className="sm:col-span-2 rounded-xl border p-4 bg-background/60 space-y-2">
                  <div className="font-semibold text-foreground">7 กลุ่มโรค</div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.diseases.length > 0 ? (
                      data.diseases.map((d) => (
                        <Badge
                          key={d}
                          className={
                            d === 'ไม่ทราบ / ไม่ระบุ'
                              ? 'bg-secondary text-secondary-foreground'
                              : 'bg-amber-100 text-amber-800 hover:bg-amber-100'
                          }
                        >
                          {d}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">ไม่มีข้อมูล</span>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-3 border-t bg-muted/30">
          <span className="text-xs text-muted-foreground font-mono">
            {data?.detailSyncedAt
              ? `ซิงก์รายละเอียดล่าสุด: ${formatBangkokDateTime(data.detailSyncedAt)}`
              : 'อ่านอย่างเดียว — ไม่มีการแก้ไขข้อมูลในระบบ'}
          </span>
          <Button type="button" variant="default" size="sm" onClick={onClose}>
            ปิด
          </Button>
        </div>
      </div>
    </div>
  );
}
