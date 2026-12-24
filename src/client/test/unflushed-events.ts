/**
 * Sends events the way a browser does. Testing Library flushes every render before the next event,
 * which hides bugs that need a second click to arrive while React is still rendering the first.
 */
type ActGlobal = typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

export async function withUnflushedEvents(actions: () => Promise<void>): Promise<void> {
  const actGlobal = globalThis as ActGlobal;
  const previous = actGlobal.IS_REACT_ACT_ENVIRONMENT;
  actGlobal.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await actions();
  } finally {
    actGlobal.IS_REACT_ACT_ENVIRONMENT = previous;
  }
}

/** Waits on microtasks only, so React's scheduled render cannot run in between. */
export async function settleBeforeRender(isSettled: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (isSettled()) return;
    await Promise.resolve();
  }
  throw new Error('Did not settle before the next render');
}

export function sendSelectChange(select: HTMLElement, value: string): void {
  if (!(select instanceof HTMLSelectElement)) throw new Error('Expected a <select>');
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export function sendMouseDown(element: HTMLElement): void {
  element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
}
