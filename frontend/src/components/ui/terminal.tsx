import * as React from 'react'
import { Terminal as TerminalIcon, Trash2 } from 'lucide-react'
import { classifyLog, logLevelToClassName, type LogLevel } from '@/features/sync/utils'

export interface TerminalEntry {
  time?: string
  msg: string
  level?: LogLevel
}

interface TerminalProps {
  entries: TerminalEntry[]
  maxHeight?: string
  autoScroll?: boolean
  onClear?: () => void
  title?: string
  emptyState?: React.ReactNode
}

/**
 * Terminal — append-only log renderer with colored levels + auto-scroll.
 *
 * Auto-scroll uses ref + useEffect (acceptable exception to shadcn anti-pattern
 * for chat — terminal logs are append-only, no bi-directional anchoring needed).
 */
export function Terminal({
  entries,
  maxHeight = 'max-h-96',
  autoScroll = true,
  onClear,
  title = 'Terminal',
  emptyState,
}: TerminalProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!autoScroll) return
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [entries, autoScroll])

  return (
    <div className="bg-black border border-zinc-800 rounded-lg overflow-hidden">
      <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 px-3 py-2 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <TerminalIcon className="size-3" />
          <span>{title}</span>
          {entries.length > 0 && (
            <span className="text-zinc-600">· {entries.length} บรรทัด</span>
          )}
        </div>
        {onClear && entries.length > 0 && (
          <button
            onClick={onClear}
            className="text-zinc-500 hover:text-zinc-300 transition-colors"
            title="ล้าง terminal"
            aria-label="ล้าง terminal"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
      <div
        ref={scrollRef}
        role="log"
        aria-label={`${title} — ${entries.length} บรรทัด`}
        // aria-live omitted intentionally: 9 rapid-fire technical lines would spam
        // screen readers. Toast (Sonner) already announces success/error at top level.
        // Users can still navigate to role="log" manually if they want details.
        className={`${maxHeight} overflow-y-auto p-3`}
      >
        {entries.length === 0 ? (
          emptyState ?? (
            <div className="text-zinc-600 text-xs font-mono">พร้อมรับคำสั่ง...</div>
          )
        ) : (
          <pre className="text-xs font-mono whitespace-pre-wrap space-y-0.5">
            {entries.map((entry, i) => {
              const level = entry.level ?? classifyLog(entry.msg)
              // Stable key: timestamp + index (logs are append-only, so position is stable per-batch)
              const key = `${entry.time ?? ''}-${i}-${entry.msg.slice(0, 20)}`
              return (
                <div key={key} className="flex gap-2">
                  {entry.time && (
                    <span className="text-zinc-600 shrink-0">{entry.time}</span>
                  )}
                  <span className={logLevelToClassName(level)}>{entry.msg}</span>
                </div>
              )
            })}
          </pre>
        )}
      </div>
    </div>
  )
}
