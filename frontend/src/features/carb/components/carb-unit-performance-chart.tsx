import type { CSSProperties } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatUnitName } from '@/lib/unit'
import type { CarbUnitPerformanceDatum } from '../utils'

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.replace('#', '')
  const value = Number.parseInt(normalized, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function getHeatmapCellStyle(percent: number, color: string): CSSProperties {
  const normalized = Math.max(0, Math.min(100, percent))
  const opacity = 0.1 + (normalized / 100) * 0.78
  const [r, g, b] = hexToRgb(color)

  return {
    backgroundColor: `rgba(${r}, ${g}, ${b}, ${opacity})`,
    color: normalized >= 60 ? '#ffffff' : '#0f172a',
  }
}

export function CarbUnitPerformanceChart({
  data,
}: {
  data: CarbUnitPerformanceDatum[]
}) {
  if (data.length === 0) return null

  const statuses = data[0]?.statuses ?? []

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="text-base">ผลการดำเนินงานนับคาร์บรายหน่วยบริการ</CardTitle>
        <p className="text-xs text-muted-foreground">
          สีเข้มขึ้นหมายถึงร้อยละการดำเนินงานสูงขึ้น · เรียงตามค่าเฉลี่ย 2 รายการจากน้อยไปมากเพื่อการแสดงผลเท่านั้น
        </p>
      </CardHeader>

      <CardContent>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[520px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="bg-muted/50">
                <th
                  scope="col"
                  className="sticky left-0 z-20 min-w-[190px] border-b border-r bg-muted/95 px-3 py-3 text-left text-xs font-semibold backdrop-blur"
                >
                  หน่วยบริการ
                </th>
                {statuses.map((status) => (
                  <th
                    key={status.short}
                    scope="col"
                    className="min-w-[150px] border-b px-2 py-3 text-center text-xs font-semibold"
                  >
                    {status.short}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {data.map((row) => (
                <tr key={row.unit} className="group">
                  <th
                    scope="row"
                    title={row.unit}
                    className="sticky left-0 z-10 border-b border-r bg-background px-3 py-3 text-left align-middle text-xs font-medium group-last:border-b-0"
                  >
                    <div className="max-w-[175px] truncate">
                      {formatUnitName(row.unit)}
                    </div>
                    <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                      อสม. {row.total.toLocaleString('th-TH')} ราย
                    </div>
                  </th>

                  {row.statuses.map((status) => (
                    <td
                      key={status.short}
                      className="border-b p-1.5 text-center align-middle group-last:border-b-0"
                    >
                      <div
                        className="flex min-h-12 items-center justify-center rounded-md px-2 py-2 font-semibold tabular-nums transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        style={getHeatmapCellStyle(status.percent, status.color)}
                        title={`${row.unit} · ${status.short}: ${status.done}/${row.total} ราย (${status.percent}%)`}
                        tabIndex={0}
                        aria-label={`${formatUnitName(row.unit)} ${status.short} ดำเนินการสำเร็จ ${status.done} จาก ${row.total} ราย คิดเป็น ${status.percent} เปอร์เซ็นต์`}
                      >
                        {status.percent}%
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
          {statuses.map((status) => (
            <div key={status.short} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm"
                style={{ backgroundColor: status.color }}
                aria-hidden="true"
              />
              <span>{status.short}</span>
            </div>
          ))}
          <span>· สีเข้มขึ้นหมายถึงร้อยละสูงขึ้น</span>
          <span>· วางเมาส์หรือโฟกัสที่ช่องเพื่อดูจำนวนสำเร็จ/ทั้งหมด</span>
        </div>
      </CardContent>
    </Card>
  )
}
