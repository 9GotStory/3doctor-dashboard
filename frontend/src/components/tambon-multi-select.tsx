import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'

interface Props {
  options: string[]
  selected: string[]
  onChange: (v: string[]) => void
}

/**
 * TambonMultiSelect — checkbox dropdown for multi-tambon comparison.
 *
 * Self-contained (no Popover dependency). Click-outside closes via mousedown
 * listener. Keyboard: button toggles via Enter/Space; checkboxes are native
 * (tab + space).
 *
 * Label shows selected count or names (up to 2, then count) to keep compact.
 */
export function TambonMultiSelect({ options, selected, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const label =
    selected.length === 0
      ? 'ทุกตำบล'
      : selected.length <= 2
        ? selected.join(', ')
        : `${selected.length} ตำบล`

  function toggle(value: string) {
    onChange(
      selected.includes(value)
        ? selected.filter((v) => v !== value)
        : [...selected, value],
    )
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 h-8 px-3 rounded-md border border-input bg-background text-sm shadow-xs hover:bg-accent"
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="text-muted-foreground">ตำบล:</span>
        <span className="font-medium max-w-[180px] truncate">{label}</span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute z-50 mt-1 left-0 bg-background border rounded-md shadow-lg max-h-72 overflow-auto w-64"
        >
          {/* "ทุกตำบล" — clears selection */}
          <label className="flex items-center gap-2 px-3 py-2 hover:bg-accent cursor-pointer border-b sticky top-0 bg-background">
            <span className="size-4 flex items-center justify-center rounded border border-input">
              {selected.length === 0 && <Check className="size-3" />}
            </span>
            <input
              type="checkbox"
              className="sr-only"
              checked={selected.length === 0}
              onChange={() => onChange([])}
            />
            <span className="text-sm font-medium">ทุกตำบล</span>
          </label>

          {options.map((t) => {
            const isSelected = selected.includes(t)
            return (
              <label
                key={t}
                className="flex items-center gap-2 px-3 py-2 hover:bg-accent cursor-pointer"
              >
                <span className="size-4 flex items-center justify-center rounded border border-input">
                  {isSelected && <Check className="size-3" />}
                </span>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={isSelected}
                  onChange={() => toggle(t)}
                />
                <span className="text-sm">{t}</span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}
