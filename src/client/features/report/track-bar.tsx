const INK = '#161f3d';
const TRACK = '#e1e6f2';
const THICKNESS = 14;

/**
 * A share done on a track of 0 to 100%, with last year's result as a circle and the figure at its
 * right, where the chart keeps 66px free. Shares above 100% fill the track; the figure is the real one.
 */
export function TrackBar({
  x,
  y,
  width,
  height,
  percent,
  previousPercent,
  fill = '#2b3f86',
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  percent: number;
  previousPercent: number | null;
  /** Colour of the part done. */
  fill?: string;
}) {
  const top = y + (height - THICKNESS) / 2;
  const middle = y + height / 2;
  const reach = (share: number) => (Math.min(share, 100) / 100) * width;
  const done = reach(percent);
  return (
    <>
      <rect x={x} y={top} width={width} height={THICKNESS} rx={THICKNESS / 2} fill={TRACK} />
      {done > 0 && (
        <rect
          x={x}
          y={top}
          // Never wider than the work done, or a tiny share could seem to pass "today"
          width={Math.max(done, 2)}
          height={THICKNESS}
          rx={Math.min(THICKNESS / 2, done / 2)}
          fill={fill}
        />
      )}
      {previousPercent !== null && (
        <circle
          cx={x + reach(previousPercent)}
          cy={middle}
          r={6.5}
          fill="#fff"
          stroke={INK}
          strokeWidth={2}
        />
      )}
      <text
        x={x + width + 66}
        y={middle}
        dy={5}
        textAnchor="end"
        fontSize={16}
        fontWeight={600}
        fill={INK}
      >
        {percent > 0 && percent < 0.05 ? '<0.1' : percent.toFixed(1)}%
      </text>
    </>
  );
}
