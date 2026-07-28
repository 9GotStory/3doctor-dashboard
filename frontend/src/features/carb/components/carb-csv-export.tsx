import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { downloadCsv, toCsv } from '../utils'
import type { CarbRecord } from '../types'

export function CarbCsvExport({ records }: { records: CarbRecord[] }) {
  const [exporting, setExporting] = useState(false)

  async function handleExport() {
    if (exporting) return
    setExporting(true)
    try {
      await new Promise((r) => setTimeout(r, 0))
      downloadCsv(toCsv(records), `carb_${new Date().toISOString().slice(0, 10)}.csv`)
    } finally {
      setExporting(false)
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
      <span className="hidden sm:inline">{exporting ? 'กำลังส่งออก...' : 'Export CSV'}</span>
    </Button>
  )
}
