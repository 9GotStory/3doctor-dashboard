import { useEffect, useState } from 'react'

/**
 * useElapsedSeconds — counts seconds elapsed since `active` became true.
 *
 * Used to show "Xs elapsed" indicators during long-running async operations
 * (e.g., sync "ALL" takes 60-90s) so users know the page isn't frozen.
 *
 * Behavior:
 *   - When `active` flips to true, starts at 0 and ticks every 1s
 *   - When `active` flips to false, stops at last value (caller can reset)
 *   - Respects prefers-reduced-motion: still ticks (this is informational,
 *     not animation — reduced-motion users still need progress feedback)
 *
 * @param active - whether the operation is currently running
 * @return number of seconds elapsed (0 when inactive)
 */
export function useElapsedSeconds(active: boolean): number {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!active) {
      setElapsed(0)
      return
    }
    setElapsed(0)
    const start = Date.now()
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000))
    }, 1000)
    return () => window.clearInterval(id)
  }, [active])

  return elapsed
}
