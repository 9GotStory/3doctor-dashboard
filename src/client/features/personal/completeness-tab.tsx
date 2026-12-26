import { useQuery } from '@tanstack/react-query';
import { DataNotes } from '@/features/report/data-notes';
import { FieldShareSection } from './components/field-share-section';
import { TabFigures } from './components/tab-figures';
import { UnitMissingSection } from './components/unit-missing-section';
import { buildCompletenessNotes } from './notes';
import { personalCompletenessQueryOptions } from './queries';
import type { ListFilters } from './vulnerable';

/** How far the registry can be trusted: what is recorded, where it is not, and what to mind. */
export function CompletenessTab({ onOpenList }: { onOpenList: (filters: ListFilters) => void }) {
  const query = useQuery(personalCompletenessQueryOptions);
  return (
    <TabFigures query={query} name="ความครบถ้วน" isEmpty={(data) => data.people === 0}>
      {(data) => (
        <>
          <FieldShareSection data={data} />
          <UnitMissingSection data={data} onOpenList={onOpenList} />
          <DataNotes notes={buildCompletenessNotes(data)} />
        </>
      )}
    </TabFigures>
  );
}
