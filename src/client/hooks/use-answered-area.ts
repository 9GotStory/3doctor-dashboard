import { useState } from 'react';
import type { AreaFilters } from '@/lib/unit-on-view';

const isSame = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * The filters that the figures on the page belong to: the ones before, while `isPlaceholderData`.
 * The same object until a filter changes, although every change of the URL makes new arrays.
 */
export function useAnsweredArea(
  { tambons, units }: AreaFilters,
  isPlaceholderData: boolean,
): AreaFilters {
  const [answered, setAnswered] = useState<AreaFilters>({ tambons, units });
  if (isPlaceholderData || (isSame(answered.tambons, tambons) && isSame(answered.units, units))) {
    return answered;
  }
  const area = { tambons, units };
  setAnswered(area);
  return area;
}
