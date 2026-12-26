import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatCount, joinThaiList, keepWords } from '@/features/overview/format';
import {
  Choice,
  FILTER_FRAME,
  FILTER_GRID,
  LIST_FRAME,
  ListTable,
  RowTitle,
  SearchBox,
  type Column,
} from '@/features/report/list-parts';
import { formatVillageName } from '@/features/report/villages';
import { formatUnitName } from '@/lib/unit';
import type { AdminVillageItem } from '@/types/api';
import { adminAreasQueryOptions } from './queries';
import { filterUnits, getUnitAreas, listNumbers, type UnitArea } from './unit-areas';

const nameVillage = (village: AdminVillageItem) =>
  formatVillageName({ ...village, villageName: village.nameTh }, false);

const COLUMNS: readonly [Column<UnitArea>, ...Column<UnitArea>[]] = [
  {
    name: 'หน่วยบริการ',
    cell: ({ unit }) => (
      <span className="block lg:whitespace-nowrap">
        <RowTitle name={formatUnitName(unit.name)} note={unit.serviceType} />
      </span>
    ),
  },
  {
    name: 'รหัส 9 หลัก',
    cell: ({ unit }) => (
      <span className="block whitespace-nowrap">
        {unit.hospcode9 || 'ไม่มีใน thaiphc'}
        <span className="block text-sm text-kram-soft">รหัสเดิม {unit.code}</span>
      </span>
    ),
  },
  { name: 'ที่ตั้ง', cell: ({ unit }) => <span className="whitespace-nowrap">ต.{unit.tambon}</span> },
  {
    name: 'หมู่บ้านที่รับผิดชอบ',
    cell: ({ unit, count, tambons }) =>
      count === 0 ? (
        'ไม่มีหมู่บ้านที่รับผิดชอบ'
      ) : (
        <>
          <p className="font-semibold">{formatCount(count)} หมู่บ้าน</p>
          {tambons.map(({ tambon, villages }) => (
            <div key={tambon} className="mt-0.5">
              {(tambons.length > 1 || tambon !== unit.tambon) && (
                <p className="text-sm text-kram-soft">ต.{tambon}</p>
              )}
              <ul className="flex flex-wrap gap-x-5">
                {villages.map((village) => (
                  <li key={village.code}>
                    {nameVillage(village)}
                    {village.isPrimaryLocation && (
                      <>
                        {' '}
                        <span className="whitespace-nowrap">(ที่ตั้งหน่วยบริการ)</span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      ),
  },
];

/** Service units with their villages. thaiphc owns both, so nothing here can be changed (ADR-0023). */
export function AdminUnitsTab() {
  const { data, isPending, isError, refetch } = useQuery(adminAreasQueryOptions);
  const [search, setSearch] = useState('');
  const [tambon, setTambon] = useState('');

  if (isPending) {
    return (
      <p role="status" className="py-12 text-center font-looped text-kram-soft">
        กำลังโหลดหน่วยบริการ…
      </p>
    );
  }
  if (isError) {
    return (
      <div role="alert" className="py-9 text-center font-looped text-kram-ink">
        <p>โหลดรายการหน่วยบริการไม่สำเร็จ</p>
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

  const { units, villageCount, tambonsWithoutUnit } = getUnitAreas(data);
  const shown = filterUnits(units, search, tambon);
  const missing = joinThaiList(
    tambonsWithoutUnit.map(
      ({ tambon: name, villages }) => `ต.${name} หมู่ที่ ${listNumbers(villages)}`,
    ),
  );

  return (
    <section
      aria-labelledby="admin-units-heading"
      className="space-y-4 font-looped tabular-nums text-kram-ink"
    >
      <div>
        <h2 id="admin-units-heading" className="text-xl font-semibold">
          {keepWords('หน่วยบริการและหมู่บ้านที่รับผิดชอบ')}
        </h2>
        <p className="mt-1 max-w-[90ch]">
          {keepWords(
            `อำเภอสองมีหน่วยบริการ ${formatCount(units.length)} แห่ง และหมู่บ้าน ${formatCount(villageCount)} แห่ง ข้อมูลนี้มาจาก thaiphc หากพบว่าไม่ถูกต้อง ให้แก้ไขที่ต้นทาง แล้วหน้านี้จะเปลี่ยนตามเมื่อนำเข้าข้อมูลพื้นที่ครั้งถัดไป`,
          )}
        </p>
        {missing && (
          <p className="mt-3 max-w-[90ch] rounded-lg bg-kram-wash px-3 py-2">
            หมู่บ้านที่ยังไม่มีหน่วยบริการรับผิดชอบใน thaiphc ได้แก่ {missing}
          </p>
        )}
      </div>

      <div className={FILTER_FRAME}>
        <div className={FILTER_GRID}>
          <SearchBox placeholder="ชื่อหน่วยบริการ หมู่บ้าน หรือรหัส" value={search} onChange={setSearch} />
          <Choice label="ตำบล" value={tambon} onChange={setTambon}>
            <option value="">ทุกตำบล</option>
            {data.subdistricts.map((sd) => (
              <option key={sd.code} value={sd.nameTh}>
                {sd.nameTh}
              </option>
            ))}
          </Choice>
        </div>
      </div>

      <div>
        <p role="status" className="mb-2 text-[15px]">
          {shown.length === 0
            ? 'ไม่พบหน่วยบริการตามที่ค้นหา'
            : `แสดงหน่วยบริการ ${formatCount(shown.length)} จาก ${formatCount(units.length)} แห่ง`}
        </p>
        {shown.length > 0 && (
          <div className={LIST_FRAME}>
            <ListTable
              caption="หน่วยบริการและหมู่บ้านที่รับผิดชอบ"
              columns={COLUMNS}
              rows={shown}
              getKey={({ unit }) => unit.code}
            />
          </div>
        )}
      </div>
    </section>
  );
}
