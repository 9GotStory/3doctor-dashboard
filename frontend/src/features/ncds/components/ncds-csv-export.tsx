import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { downloadCsv } from '../utils'
import type { NcdsRecord } from '../types'

function formatDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function NcdsCsvExport({ records }: { records: NcdsRecord[] }) {
  function handleExport() {
    const filename = `ncds_${formatDate(new Date())}.csv`
    downloadCsv(records, filename)
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleExport}
      disabled={records.length === 0}
      className="gap-2"
    >
      <Download className="size-4" />
      <span className="hidden sm:inline">Export CSV</span>
    </Button>
  )
}
