import { keepWords } from '@/features/overview/format';

/** What a reader has to know about the figures: closed, at the end of every page. */
export function DataNotes({ notes }: { notes: readonly string[] }) {
  return (
    <details className="rounded-xl border border-kram-rule bg-white px-4 sm:px-5">
      <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill">
        วิธีอ่านข้อมูล
      </summary>
      <ul className="max-w-[90ch] list-disc space-y-1.5 pb-4 pl-[18px] text-[15px] marker:text-kram-fill">
        {notes.map((note) => (
          <li key={note}>{keepWords(note)}</li>
        ))}
      </ul>
    </details>
  );
}
