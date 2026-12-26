import { useQuery } from '@tanstack/react-query';
import { DataNotes } from '@/features/report/data-notes';
import { DoctorGapSection } from './components/doctor-gap-section';
import { StaffSection } from './components/staff-section';
import { TabFigures } from './components/tab-figures';
import { VolunteerAgeSection } from './components/volunteer-age-section';
import { VolunteerLoadSection } from './components/volunteer-load-section';
import { buildDoctorsNotes } from './notes';
import { personalDoctorsQueryOptions } from './queries';
import type { VolunteerView } from './view';
import type { ListFilters } from './vulnerable';

/** Who has three doctors, and how many people each doctor looks after. */
export function DoctorsTab({
  view,
  onViewChange,
  onOpenList,
}: {
  view: VolunteerView;
  onViewChange: (change: Partial<VolunteerView>) => void;
  onOpenList: (filters: ListFilters) => void;
}) {
  const query = useQuery(personalDoctorsQueryOptions);
  return (
    <TabFigures query={query} name=" 3 หมอและ อสม." isEmpty={(data) => data.people === 0}>
      {(data) => (
        <>
          <DoctorGapSection data={data} onOpenList={onOpenList} />
          <VolunteerLoadSection
            volunteers={data.volunteers}
            view={view}
            onChange={onViewChange}
            onOpenList={onOpenList}
          />
          <VolunteerAgeSection data={data} />
          <StaffSection data={data} />
          <DataNotes notes={buildDoctorsNotes(data)} />
        </>
      )}
    </TabFigures>
  );
}
