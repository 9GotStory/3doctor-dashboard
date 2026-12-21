import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { downloadExcel } from '@/lib/excel';
import type { CarbRecord } from '../types';

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CarbExcelExport({
  records,
  budgetYear,
}: {
  records: CarbRecord[];
  budgetYear?: string;
}) {
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 0));
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `carb_${yearPart}${formatDate(new Date())}.xlsx`;
      await downloadExcel(records, filename, 'CARB');
    } catch (err) {
      toast.error(`ส่งออกล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleExport}
      disabled={exporting || records.length === 0}
      className="gap-2"
    >
      {exporting ? (
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
      ) : (
        <Download className="size-4" />
      )}
      <span className="hidden sm:inline">{exporting ? 'กำลังส่งออก...' : 'Export Excel'}</span>
    </Button>
  );
}
