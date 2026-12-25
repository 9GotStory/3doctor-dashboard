import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Search } from 'lucide-react';
import type { DashboardUnitOption } from '@/types/api';
import { formatUnitName } from '@/lib/unit';

interface Props {
  options: DashboardUnitOption[];
  selected: string[];
  /** Reports the option, not a new list: `selected` can be one render behind a quick second click. */
  onToggle: (code: string) => void;
  onClear: () => void;
}

/**
 * UnitMultiSelect — accessible checkbox disclosure dropdown for selecting one or more
 * Song District service units (รพ.สต. / รพ.) in GlobalFilterBar.
 */
export function UnitMultiSelect({ options, selected, onToggle, onClear }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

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
    // Focus inline search only on fine-pointer desktop devices to avoid popping up mobile keyboard
    const isFinePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: fine)').matches;
    if (isFinePointer && searchInputRef.current) {
      searchInputRef.current.focus();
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

  const optionByCode = useMemo(() => {
    const map = new Map<string, DashboardUnitOption>();
    for (const u of options) map.set(u.code, u);
    return map;
  }, [options]);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        formatUnitName(u.name).toLowerCase().includes(q) ||
        u.tambon.toLowerCase().includes(q) ||
        u.coveredTambons.some((t) => t.toLowerCase().includes(q)) ||
        u.code.toLowerCase().includes(q),
    );
  }, [options, search]);

  const selectedLabels = selected.map((code) => {
    const found = optionByCode.get(code);
    return found ? formatUnitName(found.name) : code;
  });

  const label =
    selected.length === 0
      ? 'ทุกหน่วยบริการ'
      : selected.length === 1
        ? (selectedLabels[0] ?? selected[0])
        : `${selected.length} หน่วยบริการ`;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setSearch('');
        }}
        className="flex min-h-10 items-center gap-2 rounded-lg border border-kram-edge bg-kram-line px-3 text-[15px] text-white hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`หน่วยบริการ: ${label}`}
        title={selectedLabels.length > 0 ? selectedLabels.join(', ') : 'ทุกหน่วยบริการ'}
      >
        <Building2 className="size-3.5 text-kram-pale flex-shrink-0" aria-hidden="true" />
        <span className="text-kram-pale">หน่วย:</span>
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
          aria-label="เลือกหน่วยบริการ"
          className="absolute z-50 mt-1 left-0 lg:left-auto lg:right-0 bg-popover text-kram-ink border rounded-md shadow-lg max-h-80 overflow-auto overscroll-contain w-80 max-w-[calc(100vw-2rem)]"
        >
          <div className="sticky top-0 z-10 bg-popover border-b p-2 space-y-1.5">
            <div className="relative">
              <Search
                className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-kram-soft"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                name="unit-search"
                autoComplete="off"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อหน่วยบริการ หรือตำบล…"
                aria-label="ค้นหาหน่วยบริการ"
                className="w-full h-10 sm:h-8 pl-8 pr-2 rounded border border-kram-control bg-background text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kram-fill"
              />
            </div>

            <label className="flex items-center gap-2 min-h-10 sm:min-h-0 px-2 py-2 sm:py-1.5 rounded hover:bg-kram-wash focus-within:bg-kram-wash has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kram-fill has-[:focus-visible]:ring-inset cursor-pointer">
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
                type="checkbox"
                className="sr-only"
                checked={selected.length === 0}
                onChange={onClear}
              />
              <span className="text-sm font-medium">ทุกหน่วยบริการ ({options.length} แห่ง)</span>
            </label>
          </div>

          {filteredOptions.length === 0 ? (
            <div className="px-3 py-4 text-center text-sm text-kram-soft">
              ไม่พบหน่วยบริการที่ตรงกับคำค้นหา
            </div>
          ) : (
            filteredOptions.map((u) => {
              const isSelected = selected.includes(u.code);
              return (
                <label
                  key={u.code}
                  className="flex items-start gap-2 min-h-10 sm:min-h-0 px-3 py-2.5 sm:py-2 hover:bg-kram-wash focus-within:bg-kram-wash has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-kram-fill has-[:focus-visible]:ring-inset cursor-pointer"
                >
                  <span
                    className={`mt-0.5 size-4 flex items-center justify-center rounded border flex-shrink-0 ${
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
                    onChange={() => onToggle(u.code)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-tight truncate">
                      {formatUnitName(u.name)}
                    </span>
                    <span className="block text-sm text-kram-soft truncate">
                      ต.{u.coveredTambons.length > 0 ? u.coveredTambons.join(', ') : u.tambon}
                      {u.villageCount > 0 ? ` ${u.villageCount} หมู่บ้าน` : ''}
                    </span>
                  </span>
                </label>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
