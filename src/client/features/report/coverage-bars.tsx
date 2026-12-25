import { lazy } from 'react';
import { formatCount } from '@/features/overview/format';
import { COVERAGE_ROW_HEIGHT, type CoverageBand } from './coverage';
import { LazyChart } from './lazy-chart';

const CoverageChart = lazy(() =>
  import('./coverage-chart').then((m) => ({ default: m.CoverageChart })),
);

/** อสม. per band, as a chart and as a table for screen readers. */
export function CoverageBars({
  bands,
  caption,
}: {
  bands: readonly CoverageBand[];
  caption: string;
}) {
  return (
    <>
      <LazyChart height={bands.length * COVERAGE_ROW_HEIGHT}>
        <div aria-hidden="true">
          <CoverageChart bands={bands} />
        </div>
      </LazyChart>
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <tbody>
            {bands.map((band) => (
              <tr key={band.name}>
                <th scope="row">{band.name}</th>
                <td>{formatCount(band.volunteers)} คน</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
