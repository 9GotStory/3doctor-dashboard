/** Browser tab title. Pass the page name only, never unit names, filters or personal names. */
export function PageTitle({ page }: { page: string }) {
  return <title>{`${page} — 3Doctor สสอ.สอง`}</title>;
}
