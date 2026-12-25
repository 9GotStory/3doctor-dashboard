import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

interface Props {
  options: string[];
  selected: string[];
  /** Reports the option, not a new list: `selected` can be one render behind a quick second click. */
  onToggle: (value: string) => void;
  onClear: () => void;
}

/**
 * TambonMultiSelect — accessible checkbox disclosure dropdown for multi-tambon comparison.
 */
export function TambonMultiSelect({ options, selected, onToggle, onClear }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstCheckboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (firstCheckboxRef.current) {
      firstCheckboxRef.current.focus();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const label =
    selected.length === 0
      ? 'ทุกตำบล'
      : selected.length <= 2
        ? selected.join(', ')
        : `${selected.length} ตำบล`;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!open)}
        className="flex min-h-10 items-center gap-2 rounded-lg border border-kram-edge bg-kram-line px-3 text-[15px] text-white hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`ตำบล: ${label}`}
      >
        <span className="text-kram-pale">ตำบล:</span>
        <span className="font-medium max-w-[180px] truncate">{label}</span>
        <ChevronDown
          className={`size-4 text-kram-pale transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="เลือกตำบล"
          className="absolute z-50 mt-1 left-0 bg-popover text-kram-ink border rounded-md shadow-lg max-h-72 overflow-auto overscroll-contain w-64 max-w-[calc(100vw-2rem)]"
        >
          <label className="flex items-center gap-2 min-h-10 sm:min-h-0 px-3 py-2 hover:bg-kram-wash focus-within:bg-kram-wash has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kram-fill has-[:focus-visible]:ring-inset cursor-pointer border-b sticky top-0 bg-popover">
            <span
              className={`size-4 flex items-center justify-center rounded border flex-shrink-0 ${
                selected.length === 0
                  ? 'bg-kram-fill text-white border-kram-fill'
                  : 'border-kram-control bg-background'
              }`}
            >
              {selected.length === 0 && <Check className="size-3" aria-hidden="true" />}
            </span>
            <input
              ref={firstCheckboxRef}
              type="checkbox"
              className="sr-only"
              checked={selected.length === 0}
              onChange={onClear}
            />
            <span className="text-sm font-medium">ทุกตำบล</span>
          </label>

          {options.map((t) => {
            const isSelected = selected.includes(t);
            return (
              <label
                key={t}
                className="flex items-center gap-2 min-h-10 sm:min-h-0 px-3 py-2 hover:bg-kram-wash focus-within:bg-kram-wash has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kram-fill has-[:focus-visible]:ring-inset cursor-pointer"
              >
                <span
                  className={`size-4 flex items-center justify-center rounded border flex-shrink-0 ${
                    isSelected
                      ? 'bg-kram-fill text-white border-kram-fill'
                      : 'border-kram-control bg-background'
                  }`}
                >
                  {isSelected && <Check className="size-3" aria-hidden="true" />}
                </span>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={isSelected}
                  onChange={() => onToggle(t)}
                />
                <span className="text-sm">{t}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
