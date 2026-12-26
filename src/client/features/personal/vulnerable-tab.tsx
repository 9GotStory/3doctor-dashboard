import { useQuery } from '@tanstack/react-query';
import { keepWords } from '@/features/overview/format';
import { DataNotes } from '@/features/report/data-notes';
import { CareSection } from './components/care-section';
import { LivingSection } from './components/living-section';
import { PlaceSection } from './components/place-section';
import { personalVulnerableQueryOptions } from './queries';
import type { PlaceView } from './view';
import type { ListFilters } from './vulnerable';

const getNotes = (ageYear: number) => [
  'หน้านี้เปิดได้เฉพาะผู้ใช้ระดับอำเภอและอ่านได้อย่างเดียว ข้อมูลทั้งหมดมาจากระบบ 3 หมอ หากพบข้อมูลที่ไม่ถูกต้อง ต้องแก้ไขในระบบต้นทาง',
  'ทะเบียนมีเฉพาะผู้ที่อยู่ในระบบ 3 หมอ จึงไม่ใช่จำนวนประชากรทั้งหมดของอำเภอ',
  `อายุนับจากปี พ.ศ. ${ageYear} ลบด้วยปีเกิด จึงอาจต่างจากหน้าคัดกรองผู้สูงอายุซึ่งนับจากปีที่เริ่มปีงบประมาณ`,
  'หน่วยบริการของแต่ละคนจัดตามหมู่บ้านที่อาศัยอยู่ หากไม่พบหมู่บ้านจึงใช้รหัสหน่วยบริการในทะเบียน',
  'ร้อยละของผู้สูงอายุนับเฉพาะผู้ที่ติดบ้านหรือติดเตียงซึ่งมีอายุ 60 ปีขึ้นไป ส่วนจำนวนคนนับทุกอายุ',
  'บ้านหนึ่งหลังคือผู้ที่มีตำบล หมู่ และบ้านเลขที่เดียวกัน ไม่นับผู้ที่ไม่มีบ้านเลขที่ หรือมีบ้านเลขที่เป็น 0 หรือ 999',
  'ไฟล์ Excel จากแท็บนี้มีเฉพาะยอดรวม ไม่มีชื่อ ที่อยู่ เบอร์โทรศัพท์ และเลขประจำตัวประชาชน',
];

const FRAME = 'rounded-xl border border-kram-rule bg-white px-5 py-9 text-center';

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
  const { data, isLoading, error, refetch } = useQuery(personalVulnerableQueryOptions);
  if (isLoading) {
    return (
      <div role="status" className="space-y-4 motion-safe:animate-pulse">
        <span className="sr-only">กำลังโหลดข้อมูลกลุ่มเปราะบาง…</span>
        <div className="h-8 w-3/5 rounded-lg bg-kram-track" />
        <div className="h-80 rounded-xl border border-kram-rule bg-white" />
        <div className="h-80 rounded-xl border border-kram-rule bg-white" />
      </div>
    );
  }
  // A failed retry keeps the figures already on the page
  if (!data) {
    return (
      <div role="alert" className={FRAME}>
        <p>{error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 min-h-10 rounded-lg bg-kram-fill px-4 font-semibold text-white hover:bg-kram focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
        >
          ลองใหม่
        </button>
      </div>
    );
  }
  if (data.district.people === 0) {
    return (
      <p className={FRAME}>
        {keepWords('ยังไม่มีรายละเอียดของประชากรในทะเบียน ตัวเลขจะแสดงหลังจากระบบดึงรายละเอียดแล้ว')}
      </p>
    );
  }
  return (
    <div className="space-y-9">
      <CareSection data={data} onOpenList={onOpenList} />
      <PlaceSection data={data} view={place} onChange={onPlaceChange} onOpenList={onOpenList} />
      {data.district.aged60 > 0 && <LivingSection data={data} onOpenList={onOpenList} />}
      <DataNotes notes={getNotes(data.ageYear)} />
    </div>
  );
}
