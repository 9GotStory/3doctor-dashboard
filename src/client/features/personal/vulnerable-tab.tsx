import { useQuery } from '@tanstack/react-query';
import { DataNotes } from '@/features/report/data-notes';
import { CareSection } from './components/care-section';
import { LivingSection } from './components/living-section';
import { PlaceSection } from './components/place-section';
import { TabFigures } from './components/tab-figures';
import { getRegistryNotes } from './notes';
import { personalVulnerableQueryOptions } from './queries';
import type { PlaceView } from './view';
import type { ListFilters } from './vulnerable';

const getNotes = (ageYear: number) => [
  ...getRegistryNotes(ageYear),
  'ร้อยละของผู้สูงอายุนับเฉพาะผู้ที่ติดบ้านหรือติดเตียงซึ่งมีอายุ 60 ปีขึ้นไป ส่วนจำนวนคนนับทุกอายุ',
  'บ้านหนึ่งหลังคือผู้ที่มีตำบล หมู่ และบ้านเลขที่เดียวกัน ไม่นับผู้ที่ไม่มีบ้านเลขที่ หรือมีบ้านเลขที่เป็น 0 หรือ 999',
  'ไฟล์ Excel จากแท็บนี้มีเฉพาะยอดรวม ไม่มีชื่อ ที่อยู่ เบอร์โทรศัพท์ และเลขประจำตัวประชาชน',
];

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
          <CareSection data={data} onOpenList={onOpenList} />
          <PlaceSection data={data} view={place} onChange={onPlaceChange} onOpenList={onOpenList} />
          {data.district.aged60 > 0 && <LivingSection data={data} onOpenList={onOpenList} />}
          <DataNotes notes={getNotes(data.ageYear)} />
        </>
      )}
    </TabFigures>
  );
}
