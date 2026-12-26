import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Header } from '@/components/layout/header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RegistryHeader } from '@/features/personal/components/registry-header';
import { CompletenessTab } from '@/features/personal/completeness-tab';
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
import { PAGE_TAB, PAGE_TABS } from '@/features/report/page-tabs';
import { REPORT_CONTENT } from '@/features/report/report-states';
import { useLatestSearchParams } from '@/hooks/use-latest-search-params';

/** Each tab with its name and the short one for a phone. */
const TABS: ReadonlyArray<readonly [PersonalTab, string, string]> = [
  ['vulnerable', 'กลุ่มเปราะบาง', 'เปราะบาง'],
  ['population', 'ประชากรในทะเบียน', 'ประชากร'],
  ['doctors', '3 หมอและ อสม.', '3 หมอ'],
  ['completeness', 'ความครบถ้วน', 'ครบถ้วน'],
  ['list', 'ทะเบียนรายชื่อ', 'รายชื่อ'],
];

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
          <TabsList aria-label="ส่วนของหน้าทะเบียนประชากร" className={PAGE_TABS}>
            {TABS.map(([key, name, shortName]) => (
              <TabsTrigger
                key={key}
                value={key}
                ref={key === 'list' ? listTabRef : undefined}
                className={PAGE_TAB}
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
          <TabsContent value="completeness" className="pt-6">
            <CompletenessTab onOpenList={openList} />
          </TabsContent>
          <TabsContent value="list" className="pt-6">
            <PersonalListTab
              filters={filters}
              summary={summary}
              onChange={changeFilters}
              onSearch={searchPeople}
              onPageChange={changePage}
              onClear={clearFilters}
            />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
