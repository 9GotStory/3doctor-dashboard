import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { NCDS_STAGES, type NcdsStage } from '@shared/index';
import { STAGE_TEXT } from '../progress';
import type { UnitProgress } from '../units';

interface Props {
  search: string;
  onSearchChange: (v: string) => void;
  /** Offered when there is more than one to choose from, or one is chosen. */
  units: readonly UnitProgress[];
  unitCode: string | null;
  onUnitChange: (code: string | null) => void;
  stage: NcdsStage | null;
  onStageChange: (stage: NcdsStage | null) => void;
  resultCount: number;
  isSuperAdmin?: boolean;
}

/**
 * NcdsFilters — view-level filters (search + service unit + stage).
 * Tambon filter is global (lives in DashboardPage) — not rendered here.
 */
export function NcdsFilters({
  search,
  onSearchChange,
  units,
  unitCode,
  onUnitChange,
  stage,
  onStageChange,
  resultCount,
  isSuperAdmin,
}: Props) {
  const placeholder = isSuperAdmin ? 'ค้นหาชื่อ, ตำบล, หน่วยบริการ...' : 'ค้นหาตำบล, หน่วยบริการ...';
  return (
    <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3 items-stretch sm:items-center">
      <div className="relative col-span-2 sm:flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder={placeholder}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-9"
        />
      </div>
      {(units.length > 1 || unitCode) && (
        <select
          aria-label="หน่วยบริการ"
          value={unitCode ?? ''}
          onChange={(e) => onUnitChange(e.target.value || null)}
          className="h-10 sm:h-9 w-full sm:w-auto rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs"
        >
          <option value="">ทุกหน่วยบริการ</option>
          {units.map((unit) => (
            <option key={unit.code} value={unit.code}>
              {unit.name}
            </option>
          ))}
        </select>
      )}
      <select
        aria-label="ขั้นของงาน"
        value={stage ?? ''}
        onChange={(e) => onStageChange((e.target.value || null) as NcdsStage | null)}
        className="h-10 sm:h-9 w-full sm:w-auto rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs"
      >
        <option value="">ทุกขั้นของงาน</option>
        {NCDS_STAGES.map((s) => (
          <option key={s} value={s}>
            {STAGE_TEXT[s].short}
          </option>
        ))}
      </select>
      <span className="col-span-2 sm:col-span-1 text-center sm:text-left text-xs sm:text-sm text-muted-foreground whitespace-nowrap">
        {resultCount} รายการ
      </span>
    </div>
  );
}
