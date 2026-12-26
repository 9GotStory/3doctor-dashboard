import { Fragment, useState } from 'react';
import { Search } from 'lucide-react';
import {
  describeShare,
  formatCount,
  formatDataDateTime,
  keepWords,
} from '@/features/overview/format';
import type { PersonalSummaryResponse } from '@/types/api';
import { describeRegistry } from '../vulnerable';

const WHITE_FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

function describeSync({ syncMeta }: PersonalSummaryResponse): string {
  const list = formatDataDateTime(syncMeta.lastListSyncAt);
  const detail = formatDataDateTime(syncMeta.lastDetailSyncAt);
  return [
    ...(list ? [`รายชื่อล่าสุดเมื่อวันที่ ${list}`] : []),
    ...(detail ? [`รายละเอียดล่าสุดเมื่อวันที่ ${detail}`] : []),
  ].join(' ');
}

function DetailProgress({ syncMeta }: PersonalSummaryResponse) {
  const { activeCount, detailSyncedCount } = syncMeta;
  if (detailSyncedCount >= activeCount) return null;
  const percent = (detailSyncedCount / activeCount) * 100;
  return (
    <div className="mt-4 max-w-[640px]">
      <p className="text-[15px]">
        {keepWords(
          `ดึงรายละเอียดแล้ว ${formatCount(detailSyncedCount)} จาก ${formatCount(activeCount)} คน คิดเป็น${describeShare(percent)} ตัวเลขในหน้านี้นับเฉพาะผู้ที่ดึงรายละเอียดแล้ว`,
        )}
      </p>
      <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-kram-line">
        <div className="h-full rounded-full bg-white" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** Top of `/personal`: what the registry holds, how new it is, and the search for one person. */
export function RegistryHeader({
  summary,
  isError,
  onRetry,
  search,
  onSearch,
}: {
  /** `undefined` while it loads or when it failed. */
  summary: PersonalSummaryResponse | undefined;
  isError: boolean;
  onRetry: () => void;
  /** Text of the list on view. */
  search: string;
  onSearch: (text: string) => void;
}) {
  const [text, setText] = useState(search);
  const [appliedSearch, setAppliedSearch] = useState(search);
  // The list was cleared or opened from a figure
  if (appliedSearch !== search) {
    setAppliedSearch(search);
    setText(search);
  }
  return (
    <section aria-label="ภาพรวมของทะเบียน" className="pb-7 pt-5 lg:pt-8">
      {summary && (
        <>
          <h2 className="text-[22px] font-semibold leading-normal lg:text-[30px]">
            {describeRegistry(summary).map((part) => (
              <Fragment key={part}>
                <span className="inline-block">{keepWords(part.trimEnd())}</span>
                {part.endsWith(' ') && ' '}
              </Fragment>
            ))}
          </h2>
          <p className="mt-1.5 text-[15px] text-kram-pale">{describeSync(summary)}</p>
          <DetailProgress {...summary} />
        </>
      )}
      {!summary && !isError && (
        <div role="status" className="space-y-3 motion-safe:animate-pulse">
          <span className="sr-only">กำลังโหลดภาพรวมของทะเบียน…</span>
          <div className="h-9 w-4/5 rounded-lg bg-kram-line" />
          <div className="h-9 w-3/5 rounded-lg bg-kram-line" />
        </div>
      )}
      {!summary && isError && (
        <p role="alert" className="text-base">
          โหลดภาพรวมของทะเบียนไม่สำเร็จ{' '}
          <button
            type="button"
            onClick={onRetry}
            className={`min-h-10 rounded-sm px-1 font-semibold underline underline-offset-4 ${WHITE_FOCUS}`}
          >
            ลองใหม่
          </button>
        </p>
      )}
      <form
        role="search"
        className="mt-5 flex max-w-[720px] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(text.trim());
        }}
      >
        <input
          type="search"
          autoComplete="off"
          aria-label="ค้นหาข้อมูลประชากร"
          placeholder="ชื่อ นามสกุล เลขประจำตัวประชาชน 13 หลัก หรือชื่อหมอ"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`min-h-11 min-w-0 flex-1 rounded-lg bg-white px-3.5 text-base text-kram-ink placeholder:text-kram-soft ${WHITE_FOCUS}`}
        />
        <button
          type="submit"
          className={`inline-flex min-h-11 flex-none items-center gap-2 rounded-lg border border-kram-edge bg-kram-line px-4 text-base font-semibold hover:bg-white hover:text-kram ${WHITE_FOCUS}`}
        >
          <Search aria-hidden="true" className="size-4" />
          ค้นหา
        </button>
      </form>
    </section>
  );
}
