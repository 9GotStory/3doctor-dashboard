import { lazy } from 'react';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { useMediaQuery } from '@/hooks/use-media-query';
import { LazyChart } from './lazy-chart';
import { NamedRows } from './named-rows';
import { PaceLegend } from './pace-legend';
import { STAGE_AXIS_HEIGHT } from './stage-groups';
import type { TrackedUnit } from './tracked-units';
import { UnitNameButton } from './unit-picking';
import { useUnitRowHeight } from './use-unit-pick';

const UnitTrackChart = lazy(() =>
  import('./unit-track-chart').then((m) => ({ default: m.UnitTrackChart })),
);

const FILL = '#2b3f86';

/** A share per service unit, today and at the end of last year, with the names as buttons. */
export function UnitTracks({
  units,
  done,
  year,
  previousYear,
  marker,
  scale = 100,
  fill = FILL,
  rowHeight: fixedHeight,
  selected,
  onSelect,
}: {
  /** Keep the same array between renders: new data rebuilds the chart. */
  units: readonly TrackedUnit[];
  /** What the filled part of a bar shows. */
  done: string;
  /** `null` = a share that is not measured against the time of the year. */
  year: FiscalYearProgress | null;
  previousYear: string;
  /** What the marker for last year shows. */
  marker?: string;
  /** End of the axis in percent. */
  scale?: number;
  fill?: string;
  /** For names that take two lines on every screen. */
  rowHeight?: number;
  selected: string;
  onSelect: (code: string) => void;
}) {
  const unitHeight = useUnitRowHeight();
  const rowHeight = fixedHeight ?? unitHeight;
  const hasNotes = useMediaQuery('(min-width: 1280px)') && units.some((unit) => unit.note);
  const hasPrevious = units.some((u) => u.percent !== null && u.previousPercent !== null);
  // Room for the word "วันนี้" above the first bar
  const offset = year?.isRunning ? 24 : 0;
  return (
    <>
      <PaceLegend
        done={done}
        fill={fill}
        year={year}
        previousYear={hasPrevious ? previousYear : null}
        marker={marker}
      />
      <div className="mt-2">
        <NamedRows
          rows={units}
          rowHeight={rowHeight}
          offset={offset}
          selected={[selected]}
          renderName={(unit) => (
            <UnitNameButton unit={unit} selected={selected} onSelect={onSelect} />
          )}
        >
          <LazyChart height={offset + units.length * rowHeight + STAGE_AXIS_HEIGHT}>
            <div aria-hidden="true">
              <UnitTrackChart
                units={units}
                year={year}
                rowHeight={rowHeight}
                offset={offset}
                fill={fill}
                scale={scale}
                hasNotes={hasNotes}
                onSelect={onSelect}
              />
            </div>
          </LazyChart>
        </NamedRows>
      </div>
    </>
  );
}
