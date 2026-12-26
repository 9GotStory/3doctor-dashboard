import { createContext, useContext, useState } from 'react';

/** What the reader chose on a tab, by name. The page holds it while another tab is open. */
export const KeptChoices = createContext<Map<string, unknown> | null>(null);

/**
 * `useState` that survives a visit to another tab, so that Back shows a tab as it was. For choices
 * that do not belong in the URL (ADR-0014). Without `KeptChoices` above it, a plain `useState`.
 */
export function useKeptState<T>(name: string, initial: T): [T, (next: T) => void] {
  const kept = useContext(KeptChoices);
  const [value, setValue] = useState<T>(() => (kept?.has(name) ? (kept.get(name) as T) : initial));
  return [
    value,
    (next) => {
      kept?.set(name, next);
      setValue(next);
    },
  ];
}
