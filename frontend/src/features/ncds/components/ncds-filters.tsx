import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import type { NcdsFilters } from '../types'

interface Props {
  filters: NcdsFilters
  onChange: (filters: NcdsFilters) => void
  tambons: string[]
  resultCount: number
}

export function NcdsFilters({ filters, onChange, tambons, resultCount }: Props) {
  return (
    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder="ค้นหาชื่อ, ตำบล, หน่วยบริการ..."
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
          className="pl-9"
        />
      </div>
      <select
        value={filters.tambon}
        onChange={(e) => onChange({ ...filters, tambon: e.target.value })}
        className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs"
      >
        <option value="">ทุกตำบล</option>
        {tambons.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <select
        value={filters.statusFilter}
        onChange={(e) =>
          onChange({ ...filters, statusFilter: e.target.value as NcdsFilters['statusFilter'] })
        }
        className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs"
      >
        <option value="all">ทุกสถานะ</option>
        <option value="complete">ครบทุกบทบาท</option>
        <option value="pending">มีรอดำเนินการ</option>
      </select>
      <span className="text-sm text-muted-foreground whitespace-nowrap">
        {resultCount} รายการ
      </span>
    </div>
  )
}
