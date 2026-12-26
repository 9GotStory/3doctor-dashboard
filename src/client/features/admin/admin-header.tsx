import { formatCount } from '@/features/overview/format';
import type { AdminOverviewResponse } from '@/types/api';

/** Sentences about the areas and the log. What is missing is named only when something is. */
function describeSystem(overview: AdminOverviewResponse): string[] {
  const { activeUnits, unitsWithHospcode9, totalVillages, mappedVillages } = overview;
  const withoutCode = activeUnits - unitsWithHospcode9;
  const withoutUnit = totalVillages - mappedVillages;
  return [
    `มีหน่วยบริการ ${formatCount(activeUnits)} แห่ง และหมู่บ้าน ${formatCount(totalVillages)} แห่ง`,
    ...(withoutUnit > 0 ? [`หมู่บ้านที่ยังไม่มีหน่วยบริการรับผิดชอบมี ${formatCount(withoutUnit)} แห่ง`] : []),
    ...(withoutCode > 0 ? [`หน่วยบริการที่ไม่มีรหัส 9 หลักมี ${formatCount(withoutCode)} แห่ง`] : []),
    `ใน 7 วันที่ผ่านมามีบันทึกการใช้งาน ${formatCount(overview.recentAuditCount)} รายการ`,
  ];
}

/** Top of `/admin`: how many accounts there are, and the areas and log entries in one line. */
export function AdminHeader({
  overview,
  isError,
  onRetry,
}: {
  /** `undefined` while it loads or when it failed. */
  overview: AdminOverviewResponse | undefined;
  isError: boolean;
  onRetry: () => void;
}) {
  return (
    <section aria-label="ภาพรวมของระบบ" className="pb-7 pt-5 lg:pt-8">
      {overview ? (
        <>
          <p className="text-[22px] font-semibold leading-normal lg:text-[30px]">
            <span className="inline-block">เปิดใช้งานอยู่ {formatCount(overview.activeUsers)} บัญชี</span>{' '}
            <span className="inline-block">จากทั้งหมด {formatCount(overview.totalUsers)} บัญชี</span>
          </p>
          <p className="mt-1.5 text-[15px] text-kram-pale">
            {describeSystem(overview).map((sentence) => (
              <span key={sentence} className="mr-4 inline-block">
                {sentence}{' '}
              </span>
            ))}
          </p>
        </>
      ) : isError ? (
        <p role="alert">
          โหลดภาพรวมของระบบไม่สำเร็จ{' '}
          <button
            type="button"
            onClick={onRetry}
            className="min-h-10 rounded-sm px-1 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            ลองใหม่
          </button>
        </p>
      ) : (
        <div role="status" className="space-y-3 motion-safe:animate-pulse">
          <span className="sr-only">กำลังโหลดภาพรวมของระบบ…</span>
          <div className="h-9 w-3/5 rounded-lg bg-kram-line" />
          <div className="h-5 w-4/5 rounded-lg bg-kram-line" />
        </div>
      )}
    </section>
  );
}
