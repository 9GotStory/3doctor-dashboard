import { useQuery } from '@tanstack/react-query';
import { DataNotes } from '@/features/report/data-notes';
import { AgeSection } from './components/age-section';
import { GroupGapSection } from './components/group-gap-section';
import { TabFigures } from './components/tab-figures';
import { UnitAgesSection } from './components/unit-ages-section';
import { buildPopulationNotes } from './notes';
import { personalPopulationQueryOptions } from './queries';
import type { ListFilters } from './vulnerable';

/** Who is in the registry by age, and which older people have no dependency group yet. */
export function PopulationTab({ onOpenList }: { onOpenList: (filters: ListFilters) => void }) {
  const query = useQuery(personalPopulationQueryOptions);
  return (
    <TabFigures query={query} name="ประชากรในทะเบียน" isEmpty={(data) => data.people === 0}>
      {(data) => (
        <>
          <AgeSection data={data} />
          <UnitAgesSection data={data} />
          <GroupGapSection data={data} onOpenList={onOpenList} />
          <DataNotes notes={buildPopulationNotes(data)} />
        </>
      )}
    </TabFigures>
  );
}
