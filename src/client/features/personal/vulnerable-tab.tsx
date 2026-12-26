import { useQuery } from '@tanstack/react-query';
import { DataNotes } from '@/features/report/data-notes';
import { CareSection } from './components/care-section';
import { LivingSection } from './components/living-section';
import { PlaceSection } from './components/place-section';
import { TabFigures } from './components/tab-figures';
import { buildVulnerableNotes } from './notes';
import { personalVulnerableQueryOptions } from './queries';
import type { PlaceView } from './view';
import type { ListFilters } from './vulnerable';

/** Who the vulnerable people of the registry are, where they are and whom they have. */
export function VulnerableTab({
  place,
  onPlaceChange,
  onOpenList,
}: {
  place: PlaceView;
  onPlaceChange: (change: Partial<PlaceView>, history: 'push' | 'replace') => void;
  onOpenList: (filters: ListFilters) => void;
}) {
  const query = useQuery(personalVulnerableQueryOptions);
  return (
    <TabFigures query={query} name="กลุ่มเปราะบาง" isEmpty={(data) => data.district.people === 0}>
      {(data) => (
        <>
          <CareSection district={data.district} onOpenList={onOpenList} />
          <PlaceSection data={data} view={place} onChange={onPlaceChange} onOpenList={onOpenList} />
          {data.district.aged60 > 0 && <LivingSection data={data} onOpenList={onOpenList} />}
          <DataNotes notes={buildVulnerableNotes(data)} />
        </>
      )}
    </TabFigures>
  );
}
