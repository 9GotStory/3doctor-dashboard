type Rgb = readonly [number, number, number];
const LOW: readonly [Rgb, Rgb] = [
  [238, 241, 250],
  [135, 152, 214],
];
const HIGH: readonly [Rgb, Rgb] = [
  [82, 104, 184],
  [30, 46, 92],
];

/**
 * The colours of a heatmap cell: one hue, darker for a higher share. It steps halfway over the mid
 * tones, on which neither dark nor white text reaches a contrast of 4.5:1.
 */
export function getHeatStyle(
  percent: number,
  /** The share with the darkest colour. */
  scale = 100,
) {
  const reach = Math.min(percent / scale, 1);
  const isHigh = reach >= 0.5;
  const [from, to] = isHigh ? HIGH : LOW;
  const t = (isHigh ? reach - 0.5 : reach) * 2;
  const [r, g, b] = [0, 1, 2].map((i) =>
    Math.round((from[i] ?? 0) + ((to[i] ?? 0) - (from[i] ?? 0)) * t),
  );
  return { background: `rgb(${r} ${g} ${b})`, color: isHigh ? '#fff' : '#161f3d' };
}
