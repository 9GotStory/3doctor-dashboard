import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

interface Props {
  options: string[];
  selected: string[];
  onChange: (v: string[]) => void;
}

/**
 * TambonMultiSelect — accessible checkbox disclosure dropdown for multi-tambon comparison.
 */
export function TambonMultiSelect({ options, selected, onChange }: Props) {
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

  function toggle(value: string) {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 h-10 sm:h-9 px-3 rounded-md border border-input bg-background text-sm shadow-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`ตำบล: ${label}`}
      >
        <span className="text-muted-foreground">ตำบล:</span>
        <span className="font-medium max-w-[180px] truncate">{label}</span>
        <ChevronDown
          className={`size-4 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="เลือกตำบล"
          className="absolute z-50 mt-1 left-0 bg-popover text-popover-foreground border rounded-md shadow-lg max-h-72 overflow-auto overscroll-contain w-64 max-w-[calc(100vw-2rem)]"
        >
          <label className="flex items-center gap-2 min-h-10 sm:min-h-0 px-3 py-2 hover:bg-accent focus-within:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-inset cursor-pointer border-b sticky top-0 bg-popover">
            <span
              className={`size-4 flex items-center justify-center rounded border flex-shrink-0 ${
                selected.length === 0
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'border-input bg-background'
              }`}
            >
              {selected.length === 0 && <Check className="size-3" aria-hidden="true" />}
            </span>
            <input
              ref={firstCheckboxRef}
              type="checkbox"
              className="sr-only"
              checked={selected.length === 0}
              onChange={() => onChange([])}
            />
            <span className="text-sm font-medium">ทุกตำบล</span>
          </label>

          {options.map((t) => {
            const isSelected = selected.includes(t);
            return (
              <label
                key={t}
                className="flex items-center gap-2 min-h-10 sm:min-h-0 px-3 py-2 hover:bg-accent focus-within:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-inset cursor-pointer"
              >
                <span
                  className={`size-4 flex items-center justify-center rounded border flex-shrink-0 ${
                    isSelected
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-input bg-background'
                  }`}
                >
                  {isSelected && <Check className="size-3" aria-hidden="true" />}
                </span>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={isSelected}
                  onChange={() => toggle(t)}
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
