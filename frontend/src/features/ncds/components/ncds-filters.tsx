import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import type { NcdsFilters } from '../types'

interface Props {
  filters: NcdsFilters
  onChange: (filters: NcdsFilters) => void
  tambons: string[]
  resultCount: number
}

export function NcdsFilters({ filters, onChange, tambons, resultCount, isSuperAdmin }: Props & { isSuperAdmin?: boolean }) {
  const placeholder = isSuperAdmin
    ? 'ค้นหาชื่อ, ตำบล, หน่วยบริการ...'
    : 'ค้นหาตำบล, หน่วยบริการ...'
  return (
    <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3 items-stretch sm:items-center">
      <div className="relative col-span-2 sm:flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder={placeholder}
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
          className="pl-9"
        />
      </div>
      <select
        value={filters.tambon}
        onChange={(e) => onChange({ ...filters, tambon: e.target.value })}
        className="h-10 sm:h-9 w-full sm:w-auto rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs"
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
        className="h-10 sm:h-9 w-full sm:w-auto rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs"
      >
        <option value="all">ทุกสถานะ</option>
        <option value="complete">ครบทุกบทบาท</option>
        <option value="pending">มีรอดำเนินการ</option>
      </select>
      <span className="col-span-2 sm:col-span-1 text-center sm:text-left text-xs sm:text-sm text-muted-foreground whitespace-nowrap">
        {resultCount} รายการ
      </span>
    </div>
  )
}
