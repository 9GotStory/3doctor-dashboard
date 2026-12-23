import { useState } from 'react';
import { Download, Info, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { getAccessibleHeatmapCellStyle } from '@/lib/heatmap';
import { formatUnitName } from '@/lib/unit';
import type { ElderlyScreenedUnitStat } from '@/types/api';

const VIOLET_RGB = [124, 58, 237] as const;
const RED_RGB = [239, 68, 68] as const;

export function ElderlyUnitPerformanceChart({
  data,
  budgetYear,
}: {
  data: ElderlyScreenedUnitStat[];
  budgetYear?: string;
}) {
  const [exporting, setExporting] = useState(false);

  if (!data || data.length === 0) return null;

  const hasUnmapped = data.some((d) => d.isUnmapped);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 0));
      const exportRows = data.map((row, idx) => ({
        ลำดับ: idx + 1,
        รหัสหน่วยบริการ: row.unitCode || '-',
        หน่วยบริการ: row.unitName,
        ตำบล: row.tambon || '-',
        'คัดกรองแล้ว (คน)': row.screened,
        'ปกติ (คน)': row.normal,
        'เสี่ยง (คน)': row.risk,
        'ร้อยละเสี่ยง (%)': row.riskPercent,
        'รอคัดกรอง (คน)': row.wait,
        'ความก้าวหน้าการคัดกรอง (%)': row.coveragePercent,
      }));
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `elderly_units_${yearPart}${formatLocalDate()}.xlsx`;
      await downloadExcel(exportRows, filename, 'ผู้สูงอายุรายหน่วย');
    } catch (err) {
      toast.error(`ส่งออกล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="space-y-1">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle className="text-base">ผลการคัดกรองผู้สูงอายุรายหน่วยบริการ</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              ความก้าวหน้า = คัดกรองแล้ว / (คัดกรองแล้ว + รอคัดกรอง) · สีเข้มขึ้นหมายถึงร้อยละสูงขึ้น ·
              เรียงจากความก้าวหน้าน้อยไปมาก
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={exporting}
            className="gap-1.5 h-10 sm:h-9 self-start sm:self-auto"
          >
            {exporting ? (
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            <span>{exporting ? 'กำลังส่งออก…' : 'ส่งออก Excel'}</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[680px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="bg-muted">
                <th
                  scope="col"
                  className="sticky left-0 z-20 min-w-[140px] sm:min-w-[200px] border-b border-r bg-muted px-3 py-3 text-left text-xs font-semibold"
                >
                  หน่วยบริการ
                </th>
                <th scope="col" className="border-b px-2 py-3 text-center text-xs font-semibold">
                  คัดกรองแล้ว
                </th>
                <th scope="col" className="border-b px-2 py-3 text-center text-xs font-semibold">
                  ปกติ
                </th>
                <th scope="col" className="border-b px-2 py-3 text-center text-xs font-semibold">
                  เสี่ยง (% เสี่ยง)
                </th>
                <th scope="col" className="border-b px-2 py-3 text-center text-xs font-semibold">
                  รอคัดกรอง
                </th>
                <th scope="col" className="border-b px-2 py-3 text-center text-xs font-semibold">
                  ความก้าวหน้า (%)
                </th>
              </tr>
            </thead>

            <tbody>
              {data.map((row) => {
                const isUnmapped = Boolean(row.isUnmapped);
                const shortUnit = isUnmapped ? row.unitName : formatUnitName(row.unitName);
                return (
                  <tr
                    key={row.unitCode || '__unmapped__'}
                    className={`group ${isUnmapped ? 'bg-muted/30' : ''}`}
                  >
                    <th
                      scope="row"
                      title={row.unitName}
                      className={`sticky left-0 z-10 border-b border-r px-3 py-2.5 text-left align-middle text-xs font-medium group-last:border-b-0 ${
                        isUnmapped ? 'bg-muted' : 'bg-card'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="max-w-[125px] sm:max-w-[175px] truncate font-semibold">
                          {shortUnit}
                        </span>
                        {isUnmapped && (
                          <Badge variant="outline" className="text-[11px] py-0 px-1.5">
                            ตกหล่น
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                        {isUnmapped
                          ? 'ผู้คัดกรองยังไม่ตรงทะเบียน อสม.'
                          : row.tambon
                            ? `ต.${row.tambon}`
                            : '—'}
                      </div>
                    </th>

                    <td className="border-b px-2 py-2 text-center align-middle font-semibold tabular-nums group-last:border-b-0">
                      {row.screened.toLocaleString('th-TH')}
                    </td>

                    <td className="border-b px-2 py-2 text-center align-middle tabular-nums text-emerald-700 group-last:border-b-0">
                      {row.normal.toLocaleString('th-TH')}
                    </td>

                    <td className="border-b p-1.5 text-center align-middle group-last:border-b-0">
                      {row.screened > 0 ? (
                        <div
                          tabIndex={0}
                          className="inline-flex min-h-12 min-w-[96px] items-center justify-center rounded-md px-2 py-1.5 font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          style={getAccessibleHeatmapCellStyle(RED_RGB, row.riskPercent)}
                          title={`${row.unitName} · เสี่ยง ${row.risk} จาก ${row.screened} คน (${row.riskPercent}%)`}
                          aria-label={`${shortUnit} พบเสี่ยง ${row.risk} จาก ${row.screened} คน คิดเป็น ${row.riskPercent} เปอร์เซ็นต์`}
                        >
                          {row.risk.toLocaleString('th-TH')} ({row.riskPercent}%)
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>

                    <td className="border-b px-2 py-2 text-center align-middle tabular-nums group-last:border-b-0">
                      <span
                        className={
                          row.wait > 0 ? 'font-semibold text-orange-700' : 'text-muted-foreground'
                        }
                      >
                        {row.wait.toLocaleString('th-TH')}
                      </span>
                    </td>

                    <td className="border-b p-1.5 text-center align-middle group-last:border-b-0">
                      {row.screened + row.wait > 0 ? (
                        <div
                          tabIndex={0}
                          className="flex min-h-12 items-center justify-center rounded-md px-2 py-1.5 font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          style={getAccessibleHeatmapCellStyle(VIOLET_RGB, row.coveragePercent)}
                          title={`${row.unitName} · คัดกรองแล้ว ${row.screened} / ${row.screened + row.wait} คน (${row.coveragePercent}%)`}
                          aria-label={`${shortUnit} คัดกรองผู้สูงอายุแล้ว ${row.screened} จาก ${row.screened + row.wait} คน คิดเป็น ${row.coveragePercent} เปอร์เซ็นต์`}
                        >
                          {row.coveragePercent}%
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span>น้อย</span>
          <div
            className="h-2.5 w-28 rounded-full"
            style={{
              background: 'linear-gradient(to right, rgba(124,58,237,0.10), rgba(124,58,237,0.88))',
            }}
            aria-hidden="true"
          />
          <span>มาก</span>
          <span className="ml-1">· วางเมาส์หรือโฟกัสที่ช่องเพื่อดูจำนวนคัดกรองแล้ว/ทั้งหมด</span>
        </div>

        {hasUnmapped && (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <Info className="size-4 flex-shrink-0 mt-0.5 text-primary" aria-hidden="true" />
            <span>
              แถว <strong>ยังไม่ระบุหน่วยบริการ</strong> คือรายการคัดกรองแล้วที่ชื่อผู้คัดกรองยังไม่ตรงทะเบียน อสม.
              NCDs (รวมอยู่ในยอด KPI ด้านบนเพื่อความครบถ้วน 100%)
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
