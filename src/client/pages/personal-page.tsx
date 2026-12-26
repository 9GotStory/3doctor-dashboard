import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { Header } from '@/components/layout/header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RegistryHeader } from '@/features/personal/components/registry-header';
import { DoctorsTab } from '@/features/personal/doctors-tab';
import { PersonalListTab } from '@/features/personal/personal-list-tab';
import { PopulationTab } from '@/features/personal/population-tab';
import { personalSummaryQueryOptions } from '@/features/personal/queries';
import {
  parseFilters,
  parsePlace,
  parseTab,
  parseVolunteers,
  setFilters,
  setPlace,
  setVolunteers,
  type PersonalTab,
  type PersonalUrlFilters,
  type PlaceView,
  type VolunteerView,
} from '@/features/personal/view';
import { VulnerableTab } from '@/features/personal/vulnerable-tab';
import { REPORT_CONTENT } from '@/features/report/report-states';
import { useLatestSearchParams } from '@/hooks/use-latest-search-params';

const PersonalAnalyticsTab = lazy(() =>
  import('@/features/personal/personal-analytics-tab').then((m) => ({
    default: m.PersonalAnalyticsTab,
  })),
);

/** Each tab with its name and the short one for a phone. */
const TABS: ReadonlyArray<readonly [PersonalTab, string, string]> = [
  ['vulnerable', 'กลุ่มเปราะบาง', 'เปราะบาง'],
  ['population', 'ประชากรในทะเบียน', 'ประชากร'],
  ['doctors', '3 หมอและ อสม.', '3 หมอ'],
  ['analytics', '3 หมอและกลุ่มโรค', 'กลุ่มโรค'],
  ['list', 'ทะเบียนรายชื่อ', 'รายชื่อ'],
];

const TAB_TRIGGER =
  'scroll-mt-4 h-auto min-h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-3 py-2 text-[15px] font-medium text-kram-soft hover:text-kram-ink data-[state=active]:border-kram-fill data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-kram-ink data-[state=active]:shadow-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kram-fill focus-visible:outline-none sm:px-4 sm:text-[17px]';

export function PersonalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const getLatestSearchParams = useLatestSearchParams();
  const [search, setSearch] = useState('');
  const tab = parseTab(searchParams);
  const filters = useMemo(
    () => ({ ...parseFilters(searchParams), search }),
    [searchParams, search],
  );
  const place = useMemo(() => parsePlace(searchParams), [searchParams]);
  const volunteers = useMemo(() => parseVolunteers(searchParams), [searchParams]);
  const { data: summary, isError, refetch } = useQuery(personalSummaryQueryOptions);

  // Links made before ADR-0014 may still carry search text: drop it without applying it.
  useEffect(() => {
    if (!searchParams.has('search')) return;
    const next = getLatestSearchParams();
    next.delete('search');
    setSearchParams(next, { replace: true });
  }, [searchParams, getLatestSearchParams, setSearchParams]);

  // A list opened from a figure is on another tab, whose top may be out of sight
  const listTabRef = useRef<HTMLButtonElement>(null);
  const shouldReveal = useRef(false);
  useEffect(() => {
    if (!shouldReveal.current || tab !== 'list') return;
    shouldReveal.current = false;
    listTabRef.current?.focus({ preventScroll: true });
    listTabRef.current?.scrollIntoView({ block: 'start' });
  }, [tab, searchParams]);

  function changeTab(value: string) {
    const next = getLatestSearchParams();
    next.set('tab', value);
    setSearchParams(next);
  }

  function changeFilters(change: Partial<PersonalUrlFilters>) {
    const next = getLatestSearchParams();
    setFilters(next, { page: 1, ...change });
    setSearchParams(next, { replace: true });
  }

  function changePage(page: number) {
    // The page number belongs to the list on screen, which a newer URL is about to replace.
    if (getLatestSearchParams().toString() !== searchParams.toString()) return;
    changeFilters({ page });
  }

  function changePlace(change: Partial<PlaceView>, history: 'push' | 'replace') {
    const next = getLatestSearchParams();
    setPlace(next, change);
    setSearchParams(next, { replace: history === 'replace' });
  }

  function changeVolunteers(change: Partial<VolunteerView>) {
    const next = getLatestSearchParams();
    setVolunteers(next, change);
    setSearchParams(next, { replace: true });
  }

  /** The list holds exactly the people of the figure that opened it: no other filter stays. */
  function openList(change: Partial<PersonalUrlFilters>, text = '') {
    const next = new URLSearchParams();
    setFilters(next, change);
    shouldReveal.current = true;
    setSearch(text);
    setSearchParams(next);
  }

  function searchPeople(text: string) {
    if (parseTab(getLatestSearchParams()) !== 'list') {
      openList({}, text);
      return;
    }
    setSearch(text);
    changeFilters({});
  }

  function clearFilters() {
    setSearch('');
    setSearchParams({ tab: 'list' }, { replace: true });
  }

  return (
    <div className="min-h-screen bg-kram-ground font-looped tabular-nums text-kram-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:text-kram focus:shadow-lg"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>
      <div className="bg-kram text-white">
        <div className={REPORT_CONTENT}>
          <Header />
          <div className="border-t border-kram-line">
            <RegistryHeader
              summary={summary}
              isError={isError}
              onRetry={() => void refetch()}
              search={search}
              onSearch={searchPeople}
            />
          </div>
        </div>
      </div>
      <main id="main-content">
        <Tabs
          value={tab}
          // Automatic activation reacts to focus: it would push twice per click and undo Back.
          activationMode="manual"
          onValueChange={changeTab}
          className={`${REPORT_CONTENT} gap-0 pb-16 pt-4`}
        >
          <TabsList
            aria-label="ส่วนของหน้าทะเบียนประชากร"
            className="h-auto w-full justify-start overflow-x-auto rounded-none border-b border-kram-control bg-transparent p-0"
          >
            {TABS.map(([key, name, shortName]) => (
              <TabsTrigger
                key={key}
                value={key}
                ref={key === 'list' ? listTabRef : undefined}
                className={TAB_TRIGGER}
              >
                <span className="sm:hidden">{shortName}</span>
                <span className="hidden sm:inline">{name}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="vulnerable" className="pt-6">
            <VulnerableTab place={place} onPlaceChange={changePlace} onOpenList={openList} />
          </TabsContent>
          <TabsContent value="population" className="pt-6">
            <PopulationTab onOpenList={openList} />
          </TabsContent>
          <TabsContent value="doctors" className="pt-6">
            <DoctorsTab view={volunteers} onViewChange={changeVolunteers} onOpenList={openList} />
          </TabsContent>
          <TabsContent value="analytics" className="pt-6">
            <ChunkErrorBoundary>
              <Suspense fallback={<p role="status">กำลังโหลดข้อมูล 3 หมอและกลุ่มโรค…</p>}>
                <PersonalAnalyticsTab enabled={tab === 'analytics'} onDrillDown={openList} />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="list" className="pt-6">
            <PersonalListTab
              filters={filters}
              summary={summary}
              onChange={changeFilters}
              onPageChange={changePage}
              onClear={clearFilters}
            />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
