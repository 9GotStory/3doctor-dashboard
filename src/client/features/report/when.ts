/** A note, or none when its case is not there. For the `notes.ts` of each page. */
export const when = (applies: boolean, note: string): string[] => (applies ? [note] : []);
