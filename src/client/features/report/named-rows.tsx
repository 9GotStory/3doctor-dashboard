import type { ReactNode } from 'react';

/**
 * Names on the left and a chart with rows of the same height on the right. `renderName` may turn a
 * name into a control as tall as its row.
 */
export function NamedRows<T extends { code: string; name: string }>({
  rows,
  rowHeight,
  offset = 0,
  selected,
  renderName,
  children,
}: {
  rows: readonly T[];
  rowHeight: number;
  /** Height of what the chart draws above its first row. */
  offset?: number;
  selected?: string;
  renderName?: (row: T) => ReactNode;
  children: ReactNode;
}) {
  const selectedRow = rows.findIndex((row) => row.code === selected);
  return (
    <div className="grid grid-cols-[128px_minmax(0,1fr)] sm:grid-cols-[178px_minmax(0,1fr)]">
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
        {selectedRow >= 0 && (
          <div
            aria-hidden="true"
            className="absolute inset-x-0 rounded-r-md bg-kram-wash"
            style={{ height: rowHeight, top: offset + selectedRow * rowHeight }}
          />
        )}
        <div className="relative">{children}</div>
      </div>
    </div>
  );
}
