import type { Ref } from 'react';
import { UNASSIGNED_HOSPCODE_FILTER } from '@shared/index';
import { Choice } from '@/features/report/list-parts';
import { NO_UNIT_NAME } from '../vulnerable';

/** One service unit or all. A code of the URL that no unit has stays in sight. */
export function UnitChoice({
  units,
  value,
  selectRef,
  onChange,
}: {
  units: ReadonlyArray<{ code: string; name: string }>;
  value: string;
  selectRef?: Ref<HTMLSelectElement>;
  onChange: (code: string) => void;
}) {
  const isKnown = value === '' || units.some((unit) => unit.code === value);
  return (
    <Choice label="หน่วยบริการ" value={value} selectRef={selectRef} onChange={onChange}>
      <option value="">ทุกหน่วยบริการ</option>
      {!isKnown && (
        <option value={value}>
          {value === UNASSIGNED_HOSPCODE_FILTER ? NO_UNIT_NAME : `รหัส ${value}`}
        </option>
      )}
      {units
        .toSorted(
          (a, b) =>
            Number(a.code === UNASSIGNED_HOSPCODE_FILTER) -
              Number(b.code === UNASSIGNED_HOSPCODE_FILTER) || a.name.localeCompare(b.name, 'th'),
        )
        .map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
    </Choice>
  );
}
