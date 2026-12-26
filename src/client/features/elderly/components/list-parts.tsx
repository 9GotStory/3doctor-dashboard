import type { DashboardUnitOption, ElderlySummaryResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { Choice } from '@/features/report/list-parts';
import type { Village } from '@/features/report/villages';
import type { DashboardView, ElderlyView } from '@/lib/dashboard-view';
import { formatUnitName, narrowUnits } from '@/lib/unit';
import { explainRegistry } from '../priority';

const MANY = 'many';

export type ListChange = Partial<ElderlyView & Pick<DashboardView, 'tambons' | 'units'>>;

/** What every list of the tab is about, and the way to change it. */
export interface ListArea {
  tambons: string[];
  units: string[];
  /** Every unit the reader can see. */
  unitOptions: readonly DashboardUnitOption[];
  budgetYear: string;
  isRunning: boolean;
  onChange: (change: ListChange) => void;
}

/** The service unit of the whole page. Left out for a reader who has one only. */
export function UnitChoice({ tambons, units, unitOptions, onChange }: ListArea) {
  if (unitOptions.length < 2) return null;
  const sorted = narrowUnits(unitOptions, tambons, units).toSorted((a, b) =>
    formatUnitName(a.name).localeCompare(formatUnitName(b.name), 'th'),
  );
  return (
    <Choice
      label="หน่วยบริการ"
      value={units.length > 1 ? MANY : (units[0] ?? '')}
      // A village belongs to its unit
      onChange={(code) => onChange({ units: code ? [code] : [], village: null })}
    >
      <option value="">ทุกหน่วยบริการ</option>
      {units.length > 1 && (
        <option value={MANY} disabled>
          เลือกไว้ {formatCount(units.length)} แห่ง
        </option>
      )}
      {sorted.map((unit) => (
        <option key={unit.code} value={unit.code}>
          {formatUnitName(unit.name)}
        </option>
      ))}
    </Choice>
  );
}

/** The tambon goes to the next line as a whole when there is no room beside the village. */
export function VillageName({ village }: { village: Village }) {
  return (
    <>
      <span className="inline-block">
        หมู่ที่ {village.villageNo} {village.villageName}
      </span>{' '}
      <span className="inline-block">ต.{village.tambon}</span>
    </>
  );
}

/** Without the registry nobody is known to be ติดบ้าน or ติดเตียง. */
export function PriorityNote({ status }: { status: ElderlySummaryResponse['registryStatus'] }) {
  if (status === 'ok') return null;
  return (
    <p className="border-b border-kram-rule px-4 py-2.5 text-sm text-kram-soft">
      {keepWords(`${explainRegistry(status)} จำนวนที่ควรคัดกรองก่อนจึงไม่รวมผู้ที่ติดบ้านหรือติดเตียง`)}
    </p>
  );
}

/** An empty cell of a list: a grey dash, with the words for screen readers. */
export function Blank({ children }: { children: string }) {
  return (
    <>
      <span aria-hidden="true" className="text-kram-soft">
        –
      </span>
      <span className="sr-only">{children}</span>
    </>
  );
}
