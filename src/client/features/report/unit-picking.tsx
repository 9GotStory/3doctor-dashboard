import { useState } from 'react';
import { keepWords } from '@/features/overview/format';
import type { StageBarsMode, StageGroup, StageStep } from './stage-groups';
import { StageBars, StageLegend } from './stage-bars';
import { useUnitRowHeight } from './use-unit-pick';

/** A group of buttons of which one is pressed. */
export function ChoiceButtons<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className={`min-h-10 rounded-full border px-3.5 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill ${
            key === value
              ? 'border-kram-fill bg-kram-fill text-white'
              : 'border-kram-control bg-white hover:border-kram-fill'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** The name beside a unit's bar, as tall as its row. */
export function UnitNameButton({
  unit: { code, name },
  selected,
  onSelect,
}: {
  unit: { code: string; name: string };
  selected: string;
  onSelect: (code: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={code === selected}
      onClick={() => onSelect(code)}
      className={`size-full rounded-l-md px-1.5 text-left text-sm leading-tight sm:text-[15px] ${
        code === selected ? 'bg-kram-wash font-semibold' : 'hover:bg-kram-wash'
      } focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill`}
    >
      {keepWords(name)}
    </button>
  );
}

/** How the อสม. of each unit split across the stages, by share or head count. */
export function UnitStageMix({
  units,
  steps,
  note,
  selected,
  onSelect,
}: {
  units: readonly StageGroup[];
  steps: readonly StageStep[];
  /** What a bar stands for and how the units are ordered. */
  note: string;
  selected: string;
  onSelect: (code: string) => void;
}) {
  const [mode, setMode] = useState<StageBarsMode>('percent');
  const rowHeight = useUnitRowHeight();
  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <p className="max-w-[60ch] flex-1 basis-72 text-sm text-kram-soft">{note}</p>
        <ChoiceButtons
          label="หน่วยของกราฟ"
          options={[
            ['percent', 'ร้อยละ'],
            ['count', 'จำนวนคน'],
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>
      <StageLegend steps={steps} />
      <StageBars
        groups={units}
        groupHeading="หน่วยบริการ"
        steps={steps}
        mode={mode}
        rowHeight={rowHeight}
        selected={[selected]}
        onSelect={onSelect}
        renderName={(unit) => (
          <UnitNameButton unit={unit} selected={selected} onSelect={onSelect} />
        )}
      />
    </>
  );
}
