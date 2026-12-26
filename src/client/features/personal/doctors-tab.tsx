import { useQuery } from '@tanstack/react-query';
import { DataNotes } from '@/features/report/data-notes';
import { DoctorGapSection } from './components/doctor-gap-section';
import { StaffSection } from './components/staff-section';
import { TabFigures } from './components/tab-figures';
import { VolunteerAgeSection } from './components/volunteer-age-section';
import { VolunteerLoadSection } from './components/volunteer-load-section';
import { getRegistryNotes } from './notes';
import { personalDoctorsQueryOptions } from './queries';
import type { VolunteerView } from './view';
import type { ListFilters } from './vulnerable';

/** Definitions of an อสม. and of their households (ADR-0021, decisions 4 and 8). */
const VOLUNTEER_NOTES = [
  'อสม. หนึ่งคนหมายถึงชื่อหมอคนที่ 1 หนึ่งชื่อในตำบลหนึ่ง ผู้ที่มีชื่อเดียวกันในตำบลเดียวกันจึงนับเป็นคนเดียว และ อสม. ที่ดูแลประชากรในสองตำบลนับเป็นสองคน',
  'หน่วยบริการของ อสม. คือหน่วยบริการที่ประชากรส่วนใหญ่ในความดูแลอาศัยอยู่',
  'จำนวนหลังคาเรือนไม่รวมบ้านที่ไม่มีบ้านเลขที่ มีบ้านเลขที่เป็น 0 หรือ 999 หรือไม่ระบุหมู่',
];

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
          <DataNotes notes={[...getRegistryNotes(data.ageYear), ...VOLUNTEER_NOTES]} />
        </>
      )}
    </TabFigures>
  );
}
