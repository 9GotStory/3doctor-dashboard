import { useQuery } from '@tanstack/react-query';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { DataNotes } from '@/features/report/data-notes';
import type { PersonalPopulationResponse } from '@/types/api';
import { AgeSection } from './components/age-section';
import { GroupGapSection } from './components/group-gap-section';
import { TabFigures } from './components/tab-figures';
import { UnitAgesSection } from './components/unit-ages-section';
import { getRegistryNotes } from './notes';
import { personalPopulationQueryOptions } from './queries';
import type { ListFilters } from './vulnerable';

function getNotes({ ageYear, unknownAge, ageBands, withoutHousehold }: PersonalPopulationResponse) {
  const unstated = ageBands.reduce((total, band) => total + band.unstated, 0);
  // Left out of every household measure (ADR-0021, decision 4)
  const { blankHouseNumber, placeholderHouseNumber, noVillage } = withoutHousehold;
  const reasons = [
    { people: blankHouseNumber, reason: 'ไม่มีบ้านเลขที่' },
    { people: placeholderHouseNumber, reason: 'มีบ้านเลขที่เป็น 0 หรือ 999' },
    { people: noVillage, reason: 'ไม่ระบุหมู่' },
  ].filter(({ people }) => people > 0);
  return [
    ...getRegistryNotes(ageYear),
    ...(unknownAge > 0
      ? [`ผู้ที่ไม่มีปีเกิดที่ใช้ได้ ${formatCount(unknownAge)} คนไม่อยู่ในแผนภูมิและไม่นับในสัดส่วนของกลุ่มอายุ`]
      : []),
    ...(unstated > 0
      ? [`ผู้ที่ไม่ระบุเพศ ${formatCount(unstated)} คนไม่อยู่ในแผนภูมิโครงสร้างอายุ แต่นับรวมในจำนวนและสัดส่วนอื่น`]
      : []),
    'การจัดกลุ่มผู้สูงอายุหมายถึงการระบุว่าเป็นกลุ่มติดสังคม ติดบ้าน หรือติดเตียง ผู้ที่มีค่าเป็น “ไม่ระบุ / ไม่ใช่ผู้สูงอายุ” นับว่ายังไม่ได้จัดกลุ่ม',
    ...(reasons.length > 0
      ? [
          `ตัวเลขเรื่องบ้านและการอยู่คนเดียวในแท็บกลุ่มเปราะบางไม่รวมผู้ที่${joinThaiList(
            reasons.map(({ people, reason }) => `${reason} จำนวน ${formatCount(people)} คน`),
          )}`,
        ]
      : []),
  ];
}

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
          <DataNotes notes={getNotes(data)} />
        </>
      )}
    </TabFigures>
  );
}
