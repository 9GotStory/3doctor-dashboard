import * as React from 'react';

/**
 * useMediaQuery — reactive CSS media query hook.
 *
 * Uses lazy initial state so the FIRST render returns the correct value
 * (no flash-of-wrong-content on mobile). Safe because this is a Vite SPA —
 * no SSR means `window` is always available during render.
 *
 * Note: shadcn's canonical `useState(false)` is for SSR frameworks where
 * `window` may not exist on first render. We don't need that here.
 */
export function useMediaQuery(query: string) {
  const [value, setValue] = React.useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );

  React.useEffect(() => {
    const result = matchMedia(query);
    function onChange(event: MediaQueryListEvent) {
      setValue(event.matches);
    }
    result.addEventListener('change', onChange);
    return () => result.removeEventListener('change', onChange);
  }, [query]);

  return value;
}

/** Convenience wrapper — true below Tailwind's md: breakpoint (768px). */
export function useIsMobile() {
  return useMediaQuery('(max-width: 767px)');
}
