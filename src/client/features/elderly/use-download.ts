import { useState } from 'react';

/** The browser reports a lost connection as a `TypeError`, in English. */
function explain(cause: unknown): string {
  if (cause instanceof TypeError) return 'เชื่อมต่อระบบไม่ได้';
  return cause instanceof Error ? cause.message : 'ไม่ทราบสาเหตุ';
}

/** Runs one download at a time and keeps what went wrong until the next one. */
export function useDownload() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(key: string, download: () => Promise<void>) {
    if (busy !== null) return;
    setBusy(key);
    setError(null);
    try {
      await download();
    } catch (cause) {
      setError(explain(cause));
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, run };
}
