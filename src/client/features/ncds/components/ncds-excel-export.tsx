import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { downloadExcel } from '@/lib/excel';
import type { NcdsRecord } from '../types';

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function NcdsExcelExport({
  records,
  budgetYear,
}: {
  records: NcdsRecord[];
  budgetYear?: string;
}) {
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      // Yield to UI thread so spinner paints before dynamic import + sheet build
      await new Promise((r) => setTimeout(r, 0));
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `ncds_${yearPart}${formatDate(new Date())}.xlsx`;
      await downloadExcel(records, filename, 'NCDs');
    } catch (err) {
      toast.error(`ส่งออกล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleExport()}
      disabled={exporting || records.length === 0}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-kram-control bg-white px-4 text-[15px] hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill disabled:cursor-not-allowed disabled:opacity-60"
    >
      {exporting ? (
        <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
      ) : (
        <Download aria-hidden="true" className="size-4" />
      )}
      {exporting ? 'กำลังส่งออก…' : 'ส่งออก Excel'}
    </button>
  );
}
