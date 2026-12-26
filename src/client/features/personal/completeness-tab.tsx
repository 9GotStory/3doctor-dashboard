import { useQuery } from '@tanstack/react-query';
import { keepWords } from '@/features/overview/format';
import { DataNotes } from '@/features/report/data-notes';
import type { PersonalCompletenessResponse } from '@/types/api';
import { getCautions } from './completeness';
import { FieldShareSection } from './components/field-share-section';
import { TabFigures } from './components/tab-figures';
import { UnitMissingSection } from './components/unit-missing-section';
import { getRegistryNotes } from './notes';
import { personalCompletenessQueryOptions } from './queries';
import type { ListFilters } from './vulnerable';

function CautionSection({ data }: { data: PersonalCompletenessResponse }) {
  return (
    <section aria-labelledby="caution-heading">
      <h2 id="caution-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        {keepWords('มีข้อใดที่ควรระวังเมื่ออ่านข้อมูลจากทะเบียนนี้')}
      </h2>
      <dl className="mt-4 space-y-4 rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
        {getCautions(data).map(({ title, text }) => (
          <div key={title} className="lg:grid lg:grid-cols-[270px_minmax(0,1fr)] lg:gap-x-3">
            <dt className="font-semibold">{keepWords(title)}</dt>
            <dd className="max-w-[90ch]">{keepWords(text)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** How far the registry can be trusted: what is recorded, where it is not, and what to mind. */
export function CompletenessTab({ onOpenList }: { onOpenList: (filters: ListFilters) => void }) {
  const query = useQuery(personalCompletenessQueryOptions);
  return (
    <TabFigures query={query} name="ความครบถ้วน" isEmpty={(data) => data.people === 0}>
      {(data) => (
        <>
          <FieldShareSection data={data} />
          <UnitMissingSection data={data} onOpenList={onOpenList} />
          <CautionSection data={data} />
          <DataNotes notes={getRegistryNotes(data.ageYear)} />
        </>
      )}
    </TabFigures>
  );
}
