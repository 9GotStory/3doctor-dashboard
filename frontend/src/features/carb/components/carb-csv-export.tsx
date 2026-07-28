import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { downloadCsv, toCsv } from '../utils'
import type { CarbRecord } from '../types'

export function CarbCsvExport({ records }: { records: CarbRecord[] }) {
  return (
    <Button variant="outline" size="sm" onClick={() => downloadCsv(toCsv(records), `carb_${new Date().toISOString().slice(0, 10)}.csv`)} disabled={records.length === 0} className="gap-2">
      <Download className="size-4" /> <span className="hidden sm:inline">Export CSV</span>
    </Button>
  )
}
