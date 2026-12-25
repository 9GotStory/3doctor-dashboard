import { useRef, useState } from 'react';
import { useIsMobile } from '@/hooks/use-media-query';

/** A long name takes two lines on a phone. */
export const useUnitRowHeight = () => (useIsMobile() ? 40 : 32);

/** Keeps the picked unit somewhere else, such as in the URL. */
export interface UnitPick {
  picked: string | null;
  onPick: (code: string) => void;
}

/** The unit whose card is open. `cardRef` goes on the card. */
export function useUnitPick<T extends { code: string }>(
  units: readonly T[],
  firstUnit: T | undefined,
  kept?: UnitPick,
) {
  const [localPick, setLocalPick] = useState<string | null>(null);
  const { picked, onPick } = kept ?? { picked: localPick, onPick: setLocalPick };
  const cardRef = useRef<HTMLElement>(null);
  function select(code: string) {
    onPick(code);
    // On a phone the card is below the chart; elsewhere it is in view already and nothing moves
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cardRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }
  // The picked unit may leave with another area or year
  return { unit: units.find((u) => u.code === picked) ?? firstUnit, select, cardRef };
}
