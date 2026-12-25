import type { ReactNode } from 'react';

/**
 * Names on the left and a chart with rows of the same height on the right. `renderName` may turn a
 * name into a control as tall as its row.
 */
export function NamedRows<T extends { code: string; name: string }>({
  rows,
  rowHeight,
  offset = 0,
  wideNames = false,
  selected,
  renderName,
  children,
}: {
  rows: readonly T[];
  rowHeight: number;
  /** Height of what the chart draws above its first row. */
  offset?: number;
  /** For names of two parts, such as a village and its unit. */
  wideNames?: boolean;
  /** Codes of the rows to mark. */
  selected?: readonly string[];
  renderName?: (row: T) => ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={`grid grid-cols-[128px_minmax(0,1fr)] ${wideNames ? 'sm:grid-cols-[250px_minmax(0,1fr)]' : 'sm:grid-cols-[178px_minmax(0,1fr)]'}`}
    >
      <ul aria-hidden={renderName ? undefined : true} style={{ paddingTop: offset }}>
        {rows.map((row) => (
          <li key={row.code} style={{ height: rowHeight }}>
            {renderName?.(row) ?? (
              <span className="flex h-full items-center px-1.5 text-sm leading-tight sm:text-[15px]">
                {row.name}
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="relative min-w-0">
        {rows.map(
          (row, i) =>
            selected?.includes(row.code) && (
              <div
                key={row.code}
                aria-hidden="true"
                className="absolute inset-x-0 rounded-r-md bg-kram-wash"
                style={{ height: rowHeight, top: offset + i * rowHeight }}
              />
            ),
        )}
        <div className="relative">{children}</div>
      </div>
    </div>
  );
}
