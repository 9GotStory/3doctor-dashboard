import { UNASSIGNED_HOSPCODE_FILTER } from '@shared/index';
import { useEffect, useRef, useState } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import { ListButton } from '@/features/report/list-button';
import { BUTTON, Choice } from '@/features/report/list-parts';
import { ChoiceButtons } from '@/features/report/unit-picking';
import type { PersonalVulnerableResponse } from '@/types/api';
import {
  describePlaces,
  MEASURE_KEYS,
  MEASURES,
  rankUnits,
  rankVillages,
  type ListFilters,
  type MeasureKey,
} from '../vulnerable';
import type { PlaceView } from '../view';
import { PlaceTable } from './place-table';
import { RankedBars } from './ranked-bars';

const FIRST_VILLAGES = 15;

type OnChange = (change: Partial<PlaceView>, history: 'push' | 'replace') => void;

function VillageRanking({
  data,
  view: { measure, unit },
  onOpenList,
}: {
  data: PersonalVulnerableResponse;
  view: PlaceView;
  onOpenList: (filters: ListFilters) => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const { who, filters } = MEASURES[measure];
  const villages = rankVillages(measure, data, unit);
  const picked = rankUnits(measure, data).find((u) => u.code === unit);
  if (villages.length === 0 && !picked?.count) {
    return <p className="py-6 text-center">{keepWords(`ไม่พบ${who}ในพื้นที่ที่เลือก`)}</p>;
  }
  const withoutVillage = picked ? picked.count - villages.reduce((n, v) => n + v.count, 0) : 0;
  return (
    <>
      <RankedBars
        rows={showsAll ? villages : villages.slice(0, FIRST_VILLAGES)}
        most={Math.max(...villages.map((v) => v.count))}
        label={`จำนวน${who.trimEnd()} จำแนกตามหมู่บ้าน`}
        canOpen={(village) => village.filters !== null}
        onOpen={(village) => {
          if (village.filters) onOpenList(village.filters);
        }}
      />
      {villages.length > 0 && (
        <p className="mt-2 text-sm text-kram-soft">กดที่แถบเพื่อเปิดรายชื่อของหมู่บ้านนั้น</p>
      )}
      {villages.length > FIRST_VILLAGES && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-kram-rule pt-3">
          <p className="text-sm text-kram-soft">
            {keepWords(
              showsAll
                ? `แสดงหมู่บ้านทั้ง ${formatCount(villages.length)} แห่ง`
                : `แสดงหมู่บ้าน ${FIRST_VILLAGES} แห่งแรก จากทั้งหมด ${formatCount(villages.length)} แห่ง`,
            )}
          </p>
          <button type="button" className={BUTTON} onClick={() => setShowsAll(!showsAll)}>
            {showsAll ? `แสดงเฉพาะ ${FIRST_VILLAGES} แห่งแรก` : 'แสดงหมู่บ้านทั้งหมด'}
          </button>
        </div>
      )}
      {withoutVillage > 0 && (
        <p className="mt-2 max-w-[90ch] text-sm text-kram-soft">
          {keepWords(
            `${villages.length > 0 ? 'อีก ' : ''}${formatCount(withoutVillage)} คนมีที่อยู่ในทะเบียนไม่ตรงกับหมู่บ้านใดที่มีหน่วยบริการดูแล จึงมีเฉพาะในรายชื่อทั้งหมดของหน่วยบริการ`,
          )}
        </p>
      )}
      {picked && picked.count > 0 && (
        <div className="mt-4">
          <ListButton
            people={picked.count}
            who={`${who}ของ ${picked.name}`}
            onClick={() => onOpenList({ ...filters, hospcode: picked.code })}
          />
        </div>
      )}
    </>
  );
}

function PlaceChart({
  data,
  view,
  onChange,
  onOpenList,
}: {
  data: PersonalVulnerableResponse;
  view: PlaceView;
  onChange: OnChange;
  onOpenList: (filters: ListFilters) => void;
}) {
  const { measure, by, unit } = view;
  const units = rankUnits(measure, data);
  // The bar that was pressed is gone, so the focus goes to the choice that it made
  const unitRef = useRef<HTMLSelectElement>(null);
  const hasPressedBar = useRef(false);
  useEffect(() => {
    if (by === 'village' && hasPressedBar.current) unitRef.current?.focus();
    hasPressedBar.current = false;
  }, [by, unit]);
  const isKnownUnit = unit === '' || units.some((u) => u.code === unit);
  return (
    <div className="rounded-xl border border-kram-rule bg-white px-3.5 py-4 sm:px-5">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-full min-w-0 lg:w-[430px]">
          <Choice
            label="กลุ่มที่แสดง"
            value={measure}
            onChange={(value) => onChange({ measure: value as MeasureKey }, 'replace')}
          >
            {MEASURE_KEYS.map((key) => (
              <option key={key} value={key}>
                {MEASURES[key].label}
              </option>
            ))}
          </Choice>
        </div>
        <ChoiceButtons
          label="ระดับของแผนภูมิ"
          options={[
            ['unit', 'รายหน่วยบริการ'],
            ['village', 'รายหมู่บ้าน'],
          ]}
          value={by === 'village' ? 'village' : 'unit'}
          onChange={(value) => onChange({ by: value, unit: '' }, 'replace')}
        />
        {by === 'village' && (
          <div className="w-full min-w-0 sm:w-64">
            <Choice
              label="หน่วยบริการ"
              value={unit}
              selectRef={unitRef}
              onChange={(value) => onChange({ unit: value }, 'replace')}
            >
              <option value="">ทุกหน่วยบริการ</option>
              {!isKnownUnit && (
                <option value={unit}>
                  {unit === UNASSIGNED_HOSPCODE_FILTER ? 'ยังระบุหน่วยบริการไม่ได้' : `รหัส ${unit}`}
                </option>
              )}
              {units
                .toSorted((a, b) => a.name.localeCompare(b.name, 'th'))
                .map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
            </Choice>
          </div>
        )}
      </div>
      {by === 'village' ? (
        <VillageRanking key={unit} data={data} view={view} onOpenList={onOpenList} />
      ) : (
        <>
          <RankedBars
            rows={units}
            most={Math.max(...units.map((u) => u.count))}
            label={`จำนวน${MEASURES[measure].who.trimEnd()} จำแนกตามหน่วยบริการ`}
            canOpen={(row) => row.count > 0}
            onOpen={(row) => {
              if (row.hasVillages) {
                hasPressedBar.current = true;
                onChange({ by: 'village', unit: row.code }, 'push');
              } else onOpenList({ ...MEASURES[measure].filters, hospcode: row.code });
            }}
          />
          <p className="mt-2 text-sm text-kram-soft">กดที่แถบเพื่อดูหมู่บ้านของหน่วยบริการนั้น</p>
        </>
      )}
    </div>
  );
}

/** Which units and villages have the most people of one vulnerable group. */
export function PlaceSection({
  data,
  view,
  onChange,
  onOpenList,
}: {
  data: PersonalVulnerableResponse;
  /** Lives in the page URL (ADR-0014). */
  view: PlaceView;
  onChange: OnChange;
  onOpenList: (filters: ListFilters) => void;
}) {
  return (
    <section aria-labelledby="place-heading">
      <h2 id="place-heading" className="text-balance text-xl font-semibold lg:text-2xl">
        กลุ่มเปราะบางอยู่ที่หน่วยบริการใด
      </h2>
      <p aria-live="polite" className="mt-1 max-w-[90ch]">
        {keepWords(describePlaces(view.measure, data))}
      </p>
      <div className="my-3 flex flex-wrap gap-x-6 gap-y-2">
        <ChoiceButtons
          label="รูปแบบ"
          options={[
            ['chart', 'แผนภูมิ'],
            ['table', 'ตารางสรุป'],
          ]}
          value={view.show}
          onChange={(show) => onChange({ show, by: 'unit', unit: '' }, 'replace')}
        />
        {view.show === 'table' && (
          <ChoiceButtons
            label="ระดับของตาราง"
            options={[
              ['unit', 'รายหน่วยบริการ'],
              ['tambon', 'รายตำบล'],
            ]}
            value={view.by === 'tambon' ? 'tambon' : 'unit'}
            onChange={(by) => onChange({ by }, 'replace')}
          />
        )}
      </div>
      {view.show === 'table' ? (
        <PlaceTable
          key={view.by}
          data={data}
          by={view.by === 'tambon' ? 'tambon' : 'unit'}
          onOpenList={onOpenList}
        />
      ) : (
        <PlaceChart data={data} view={view} onChange={onChange} onOpenList={onOpenList} />
      )}
    </section>
  );
}
