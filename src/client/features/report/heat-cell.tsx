import { keepWords } from '@/features/overview/format';
import { getHeatStyle } from './heat-style';

/** One figure of a heatmap. A button when it opens a list. */
export function HeatCell({
  figure,
  label,
  percent,
  scale,
  name,
  marksLinks = false,
  onOpen,
}: {
  figure: string;
  /** The figure in full, for screen readers and the tooltip. */
  label: string;
  /** `null`: too little to compare, so without a colour. */
  percent: number | null;
  /** The share with the darkest colour. */
  scale?: number;
  /** Where no column heading says what the figure is. */
  name?: string;
  /** Underlines the figure of a button, among cells of which some never open anything. */
  marksLinks?: boolean;
  onOpen?: () => void;
}) {
  // Rounded like the figure, so that equal figures have one colour
  const style = percent === null ? undefined : getHeatStyle(Math.round(percent), scale);
  const look = `flex size-full min-h-12 flex-col items-center justify-center rounded px-1 py-1 text-[15px] font-medium ${style ? '' : 'border border-kram-rule bg-white'}`;
  const content = (
    <>
      {name && (
        <span className="text-center text-sm font-normal leading-tight">{keepWords(name)}</span>
      )}
      <span className={marksLinks && onOpen ? 'underline underline-offset-4' : undefined}>
        {figure}
      </span>
    </>
  );
  if (!onOpen) {
    return (
      <span title={label} className={look} style={style}>
        <span className="sr-only">{label}</span>
        <span aria-hidden="true" className="contents">
          {content}
        </span>
      </span>
    );
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={`${label} ดูรายชื่อ`}
      onClick={onOpen}
      className={`${look} hover:outline-2 hover:-outline-offset-2 hover:outline-kram-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-kram-ink`}
      style={style}
    >
      {content}
    </button>
  );
}

/** The colours from 0 to `scale`. */
export function HeatScale({ label, scale }: { label: string; scale: number }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-kram-soft">
      {keepWords(label)} 0
      <span aria-hidden="true" className="flex gap-0.5">
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((step) => (
          <span
            key={step}
            className="h-3.5 w-6 rounded-sm"
            style={{ background: getHeatStyle(step * scale, scale).background }}
          />
        ))}
      </span>
      {scale}
    </p>
  );
}
