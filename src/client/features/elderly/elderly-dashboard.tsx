import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAnsweredArea } from '@/hooks/use-answered-area';
import type { DashboardUnitOption } from '@/types/api';
import { getFiscalYearProgress } from '@/features/overview/pace';
import {
  ReloadingNotice,
  REPORT_CONTENT,
  ReportError,
  ReportSkeleton,
} from '@/features/report/report-states';
import { DataNotes } from '@/features/report/data-notes';
import { type DashboardView, type ElderlySection, type ElderlyView } from '@/lib/dashboard-view';
import { BacklogSection } from './components/backlog-section';
import { ElderlyHeader } from './components/elderly-header';
import { GroupSection } from './components/group-section';
import { ListsTab } from './components/lists-tab';
import { PaceSection } from './components/pace-section';
import { PrioritySection } from './components/priority-section';
import { ResultsTab } from './components/results-tab';
import { UnitSection, type BacklogView } from './components/unit-section';
import { buildProgressNotes } from './notes';
import { countPeople } from './progress';
import { elderlyResultsQueryOptions, elderlySummaryQueryOptions } from './queries';
import { buildUnitRisks, describeTopDimension } from './result-units';
import { buildUnits } from './units';

const SECTIONS: ReadonlyArray<readonly [ElderlySection | 'progress', string]> = [
  ['progress', 'ความคืบหน้า'],
  ['results', 'ผลการคัดกรอง'],
  ['list', 'รายชื่อและใบงาน'],
];

const SECTION_TRIGGER =
  'scroll-mt-4 h-auto min-h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-2 py-2 text-[15px] font-medium text-kram-soft hover:text-kram-ink data-[state=active]:border-kram-fill data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-kram-ink data-[state=active]:shadow-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kram-fill focus-visible:outline-none sm:px-4 sm:text-[17px]';

/** A section opens without what was chosen on the list before. */
const NO_LIST_VIEW: Omit<ElderlyView, 'section' | 'focus'> = {
  group: null,
  only: [],
  dimension: null,
  village: null,
  screenerHash: null,
  sheets: null,
  state: null,
};

export function ElderlyDashboard({
  tambons,
  units,
  unitOptions,
  budgetYear,
  view,
  onViewChange,
  onPickUnit,
  onOpenOverview,
}: {
  tambons: string[];
  units: string[];
  unitOptions: DashboardUnitOption[];
  budgetYear: string;
  /** Lives in the page URL (ADR-0014). */
  view: ElderlyView;
  /** `push` for a step that Back should undo. */
  onViewChange: (
    change: Partial<ElderlyView & Pick<DashboardView, 'tambons' | 'units'>>,
    history: 'push' | 'replace',
  ) => void;
  onPickUnit: (unitCode: string) => void;
  onOpenOverview: () => void;
}) {
  const { data, isLoading, isFetching, isPlaceholderData, error, refetch } = useQuery(
    elderlySummaryQueryOptions(budgetYear, tambons, units),
  );
  // Every pick rewrites the URL, and the charts need stable data
  const answered = useAnsweredArea({ tambons, units }, isPlaceholderData);
  const built = useMemo(
    () => buildUnits(data?.units ?? [], unitOptions, answered.tambons, answered.units),
    [data, unitOptions, answered],
  );
  const year = useMemo(
    () => getFiscalYearProgress(data?.budgetYear ?? budgetYear),
    [data, budgetYear],
  );
  // Here, so that it is still chosen after a visit to another section
  const [backlogView, setBacklogView] = useState<BacklogView>('coverage');
  const [dimension, setDimension] = useState<string | null>(null);

  // After the page itself: both read the whole registry. ผลการคัดกรอง opens with the same answer
  const { data: results, isPlaceholderData: isOldResults } = useQuery({
    ...elderlyResultsQueryOptions(budgetYear, tambons, units),
    enabled: data !== undefined && !isPlaceholderData,
  });
  const topDimensions = useMemo(
    () =>
      new Map(
        isOldResults
          ? []
          : buildUnitRisks(results?.units ?? []).units.map((unit) => [
              unit.code,
              describeTopDimension(unit),
            ]),
      ),
    [results, isOldResults],
  );

  // A list opened from a chart stands below it, or on another tab
  const listTabRef = useRef<HTMLButtonElement>(null);
  const shouldReveal = useRef(false);
  // A list opened from a figure must hold as many people, so it starts without a search of before
  const [visit, setVisit] = useState(0);
  function revealList() {
    shouldReveal.current = false;
    listTabRef.current?.focus({ preventScroll: true });
    // At once: a list that loads meanwhile would stop a smooth scroll half-way
    listTabRef.current?.scrollIntoView({ block: 'start' });
  }
  useEffect(() => {
    if (shouldReveal.current && view.section === 'list') revealList();
  }, [view]);
  function openList(change: Parameters<typeof onViewChange>[0]) {
    shouldReveal.current = true;
    setVisit(visit + 1);
    onViewChange({ section: 'list', ...NO_LIST_VIEW, ...change }, 'push');
  }

  if (isLoading) return <ReportSkeleton label="การคัดกรองผู้สูงอายุ" />;
  // A failed retry keeps the figures already on the page
  if (!data) {
    return (
      <ReportError
        message={error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'}
        onRetry={refetch}
      />
    );
  }

  const total = data.total && countPeople(data.total) > 0 ? data.total : null;
  const section = view.section ?? 'progress';
  const isWholeGroup =
    section === 'list' &&
    !view.sheets &&
    view.only.length === 0 &&
    view.dimension === null &&
    view.village === null &&
    view.screenerHash === null;
  const listGroup = isWholeGroup ? (view.group ?? 'waiting') : null;

  return (
    <>
      <ReloadingNotice
        active={
          isPlaceholderData || (section === 'results' && results !== undefined && isOldResults)
        }
      />
      <div className="font-looped tabular-nums text-kram-ink" aria-busy={isPlaceholderData}>
        <ElderlyHeader
          total={total}
          year={year}
          budgetYear={data.budgetYear}
          updatedAt={data.updatedAt}
          selected={listGroup}
          onSelectGroup={(group) => {
            // Already open: a second history entry would make Back seem broken
            if (group === listGroup) {
              setVisit(visit + 1);
              revealList();
            } else openList({ group });
          }}
        />
        {/* The filters of a list stay when nobody matches them: they are the way back */}
        {(total || section === 'list') && (
          <Tabs
            value={section}
            // Automatic activation reacts to focus: it would push twice per click and undo Back
            activationMode="manual"
            onValueChange={(value) =>
              onViewChange(
                {
                  section: value === 'progress' ? null : (value as ElderlySection),
                  ...NO_LIST_VIEW,
                },
                'push',
              )
            }
            className={`${REPORT_CONTENT} gap-0 pb-16 pt-4`}
          >
            <TabsList
              aria-label="ส่วนของหน้าคัดกรองผู้สูงอายุ"
              className="h-auto w-full justify-start overflow-x-auto rounded-none border-b border-kram-control bg-transparent p-0"
            >
              {SECTIONS.map(([key, name]) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  ref={key === 'list' ? listTabRef : undefined}
                  className={SECTION_TRIGGER}
                >
                  {name}
                </TabsTrigger>
              ))}
            </TabsList>
            {total && (
              <TabsContent value="progress" className="space-y-8 pt-6">
                <PaceSection total={total} year={year} budgetYear={data.budgetYear} />
                <UnitSection
                  units={built}
                  summaryUnits={data.units}
                  registryStatus={data.registryStatus}
                  year={year}
                  budgetYear={data.budgetYear}
                  topDimensions={topDimensions}
                  view={backlogView}
                  onViewChange={setBacklogView}
                  pick={{ picked: view.focus, onPick: onPickUnit }}
                  onOpenList={(unitCode) => openList({ group: 'waiting', units: [unitCode] })}
                />
                <BacklogSection
                  total={total}
                  isRunning={year.isRunning}
                  onOpenVolunteers={() => openList({ sheets: 'volunteers', state: 'notStarted' })}
                />
                <PrioritySection
                  total={total}
                  registryStatus={data.registryStatus}
                  isRunning={year.isRunning}
                  budgetYear={data.budgetYear}
                  onOpenList={(trait) => openList({ group: 'waiting', only: [trait] })}
                />
                <GroupSection
                  total={total}
                  registryStatus={data.registryStatus}
                  onRetry={refetch}
                  isRetrying={isFetching}
                />
                <DataNotes notes={buildProgressNotes(total, data, year, built)} />
              </TabsContent>
            )}
            <TabsContent value="results" className="pt-6">
              <ResultsTab
                tambons={tambons}
                units={units}
                budgetYear={budgetYear}
                isRunning={year.isRunning}
                summary={total}
                pick={{ picked: dimension, onPick: setDimension }}
                onOpenDimension={(number, unitCode) =>
                  openList({
                    group: 'screened',
                    dimension: number,
                    ...(unitCode && { units: [unitCode] }),
                  })
                }
                onOpenManyRisks={() => openList({ group: 'threeOrMore' })}
              />
            </TabsContent>
            <TabsContent value="list" className="pt-6">
              <ListsTab
                key={visit}
                view={view}
                summary={data}
                isStale={isPlaceholderData}
                tambons={tambons}
                units={units}
                unitOptions={unitOptions}
                budgetYear={budgetYear}
                isRunning={year.isRunning}
                onChange={(change) => onViewChange(change, 'replace')}
                onOpenOverview={onOpenOverview}
                onOpenVillage={(unitCode, village) =>
                  openList({ group: 'waiting', units: [unitCode], village })
                }
              />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </>
  );
}
