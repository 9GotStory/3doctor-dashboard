import { useState } from 'react';

/** Text of a search box. It follows the search that the list applies, also when that is cleared. */
export function useSearchText(applied: string) {
  const [text, setText] = useState(applied);
  const [lastApplied, setLastApplied] = useState(applied);
  if (lastApplied !== applied) {
    setLastApplied(applied);
    setText(applied);
  }
  return [text, setText] as const;
}
