import type { CSSProperties } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatUnitName } from '@/lib/unit'
import type { NcdsUnitPerformanceDatum } from '../utils'

function getHeatmapCellStyle(percent: number): CSSProperties {
  const normalized = Math.max(0, Math.min(100, percent))
  const opacity = 0.1 + (normalized / 100) * 0.78

  return {
    backgroundColor: `rgba(13, 148, 136, ${opacity})`,
    color: normalized >= 60 ? '#ffffff' : '#0f172a',
  }
}

export function NcdsUnitPerformanceChart({
  data,
}: {
  data: NcdsUnitPerformanceDatum[]
}) {
  if (data.length === 0) return null

  const roles = data[0]?.roles ?? []

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="text-base">
          ผลการดำเนินงาน 5 บทบาทรายหน่วยบริการ
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          สีเข้มขึ้นหมายถึงร้อยละการดำเนินงานสูงขึ้น · เรียงตามค่าเฉลี่ย 5 บทบาทจากน้อยไปมากเพื่อการแสดงผลเท่านั้น
        </p>
      </CardHeader>

      <CardContent>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[820px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="bg-muted/50">
                <th
                  scope="col"
                  className="sticky left-0 z-20 min-w-[190px] border-b border-r bg-muted/95 px-3 py-3 text-left text-xs font-semibold backdrop-blur"
                >
                  หน่วยบริการ
                </th>
                {roles.map((role) => (
                  <th
                    key={role.short}
                    scope="col"
                    className="min-w-[118px] border-b px-2 py-3 text-center text-xs font-semibold"
                  >
                    {role.short}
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

                  {row.roles.map((role) => (
                    <td
                      key={role.short}
                      className="border-b p-1.5 text-center align-middle group-last:border-b-0"
                    >
                      <div
                        className="flex min-h-12 items-center justify-center rounded-md px-2 py-2 font-semibold tabular-nums transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        style={getHeatmapCellStyle(role.percent)}
                        title={`${row.unit} · ${role.short}: ${role.done}/${row.total} ราย (${role.percent}%)`}
                        tabIndex={0}
                        aria-label={`${formatUnitName(row.unit)} ${role.short} ดำเนินการสำเร็จ ${role.done} จาก ${row.total} ราย คิดเป็น ${role.percent} เปอร์เซ็นต์`}
                      >
                        {role.percent}%
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>น้อย</span>
          <div
            className="h-2.5 w-28 rounded-full"
            style={{
              background:
                'linear-gradient(to right, rgba(13,148,136,0.10), rgba(13,148,136,0.88))',
            }}
            aria-hidden="true"
          />
          <span>มาก</span>
          <span className="ml-1">· วางเมาส์หรือโฟกัสที่ช่องเพื่อดูจำนวนสำเร็จ/ทั้งหมด</span>
        </div>
      </CardContent>
    </Card>
  )
}
