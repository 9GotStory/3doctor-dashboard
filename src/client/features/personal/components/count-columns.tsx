import { lazy, type ReactNode } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from '@/features/report/lazy-chart';
import type { CountColumn } from '../doctors';

const ColumnChart = lazy(() => import('./column-chart').then((m) => ({ default: m.ColumnChart })));

const HEIGHT = 260;

/** How many อสม. are in each column, as a chart and as a table for screen readers. */
export function CountColumns({
  title,
  caption,
  axis,
  columns,
  children,
}: {
  title: string;
  /** The title of the table, in full. */
  caption: string;
  /** What the columns stand for, over the first column of the table. */
  axis: string;
  columns: CountColumn[];
  /** The key, between the title and the chart. */
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-[17px] font-semibold">{keepWords(title)}</h3>
      {children}
      <LazyChart height={HEIGHT}>
        <div aria-hidden="true">
          <ColumnChart columns={columns} height={HEIGHT} />
        </div>
      </LazyChart>
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{axis}</th>
              <th scope="col">อสม. (คน)</th>
            </tr>
          </thead>
          <tbody>
            {columns.map(({ name, longName, count }) => (
              <tr key={name}>
                <th scope="row">{longName}</th>
                <td>{formatCount(count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
