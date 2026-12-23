import type { CSSProperties } from 'react';

function linearizeChannel(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

const WHITE_LUMINANCE = 1;

/**
 * Computes an executive heatmap cell style using `DESIGN.md` §5.2 continuous opacity ramp
 * (`0.10`–`0.88`) over a white card surface, selecting `#ffffff` text ONLY when the composited
 * cell meets WCAG 2.1 AA (`>= 4.5:1`) contrast against white, and `#0f172a` otherwise.
 */
export function getAccessibleHeatmapCellStyle(
  rgb: readonly [number, number, number],
  percent: number,
): CSSProperties {
  const normalized = Math.max(0, Math.min(100, percent));
  const alpha = 0.1 + (normalized / 100) * 0.78;
  const [r, g, b] = rgb;

  // Composite rgba(r, g, b, alpha) over white (#ffffff)
  const compR = r * alpha + 255 * (1 - alpha);
  const compG = g * alpha + 255 * (1 - alpha);
  const compB = b * alpha + 255 * (1 - alpha);
  const bgLum = relativeLuminance(compR, compG, compB);
  const whiteContrast = contrastRatio(WHITE_LUMINANCE, bgLum);

  return {
    backgroundColor: `rgba(${r}, ${g}, ${b}, ${alpha})`,
    color: whiteContrast >= 4.5 ? '#ffffff' : '#0f172a',
  };
}
