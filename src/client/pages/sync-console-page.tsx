import { maskPII, quoteColumns } from '@shared/index';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Calendar,
  Clock,
  FileSearch,
  HeartPulse,
  Layers,
  Loader2,
  Salad,
  Square,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Terminal, type TerminalEntry } from '@/components/ui/terminal';
import {
  budgetYearsQueryOptions,
  personalSyncStatusQueryOptions,
  syncStatusQueryOptions,
} from '@/features/sync/queries';
import { useAnimatedLogs } from '@/hooks/use-animated-logs';
import { useElapsedSeconds } from '@/hooks/use-elapsed-seconds';
import { formatDataDateTime } from '@/features/overview/format';
import { api } from '@/lib/api';
import { buildSyncBudgetYears, getCurrentBudgetYear, normalizeBudgetYear } from '@/lib/budget-year';
import { runBrowserSync, type SyncProgress } from '@/lib/sync-client';
import { describeSync, SYNC_NAMES } from '@/lib/sync-names';
import type { MetaInfo } from '@/types/api';

interface ModuleButton {
  key: 'NCDS' | 'CARB' | 'ELDERLY' | 'ALL';
  icon: typeof Activity;
  color: string;
  estimate: string;
}

interface FetchVariables {
  moduleKey: ModuleButton['key'];
  budgetYear: string;
}

const MODULES: ModuleButton[] = [
  {
    key: 'NCDS',
    icon: Activity,
    color: 'text-emerald-400',
    estimate: '10 ถึง 20 วินาที',
  },
  {
    key: 'CARB',
    icon: Salad,
    color: 'text-orange-400',
    estimate: '10 ถึง 20 วินาที',
  },
  {
    key: 'ELDERLY',
    icon: HeartPulse,
    color: 'text-violet-400',
    estimate: '20 ถึง 40 วินาที',
  },
  {
    key: 'ALL',
    icon: Layers,
    color: 'text-sky-400',
    estimate: '60 ถึง 90 วินาที',
  },
];

const PHASES: Partial<Record<SyncProgress['phase'], string>> = {
  fetching: 'ดึงไฟล์',
  parsing: 'อ่านไฟล์',
  touching: 'เทียบกับข้อมูลเดิม',
  uploading: 'บันทึก',
  committing: 'บันทึก',
};

function formatProgressDetail(progress: SyncProgress | null): string | null {
  if (!progress) return null;
  const { moduleKey, moduleIndex, moduleTotal, phase, chunkIndex, chunkTotal } = progress;
  const step = moduleTotal > 1 ? `${SYNC_NAMES[moduleKey]} (${moduleIndex}/${moduleTotal}) ` : '';
  const chunk = phase === 'uploading' && chunkTotal ? `ชุดที่ ${chunkIndex}/${chunkTotal}` : '';
  return `${step}${PHASES[phase] ?? ''}${chunk}`.trim();
}

const formatSyncTime = (value: string | undefined) =>
  formatDataDateTime(value ?? null) ?? 'ยังไม่มีข้อมูล';

/** The Worker stores a result with a sign and a dash for the log, such as `✅ สำเร็จ — 2 แถว`. */
function LastStatus({ children: status = '' }: { children: string | undefined }) {
  if (status === 'unknown') return null; // never synced
  const isProblem = /^(❌|⚠️)/u.test(status);
  return (
    <div className={`mt-1 ${isProblem ? 'text-amber-400' : 'text-zinc-400'}`}>
      {status.replace(/^(✅|❌|⚠️)\s*/u, '').replaceAll(' — ', ' ')}
    </div>
  );
}

/** Which columns the file in use brought or lost, until a run without a difference (ADR-0027). */
function ColumnChanges({
  changes,
  budgetYear,
}: {
  changes: MetaInfo['columnChanges'];
  budgetYear: string;
}) {
  if (!changes) return null;
  // The parser joins a merged header and the one under it with `_`
  const quote = (columns: readonly string[]) =>
    quoteColumns(columns.map((column) => column.replaceAll('_', ' ')));
  return (
    <>
      {changes.added.length > 0 && (
        <div className="mt-1 break-words text-amber-400">
          {`ไฟล์ปีงบประมาณ ${budgetYear} มีคอลัมน์ใหม่ ${quote(changes.added)}`}
        </div>
      )}
      {changes.removed.length > 0 && (
        <div className="mt-1 break-words text-amber-400">
          {`ไฟล์ปีงบประมาณ ${budgetYear} ไม่มีคอลัมน์ ${quote(changes.removed)} แล้ว`}
        </div>
      )}
    </>
  );
}

/** The result takes the place of the loading toast, without its hint of how long it takes. */
const SYNC_DONE = { id: 'sync', description: undefined };

export function SyncConsolePage() {
  const qc = useQueryClient();
  const [logEntries, setLogEntries] = useState<TerminalEntry[]>([]);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);

  const fallbackCurrentYear = useMemo(() => getCurrentBudgetYear(), []);
  const { data: budgetYearsData } = useQuery(budgetYearsQueryOptions);
  const validBudgetYears = budgetYearsData && !budgetYearsData.error ? budgetYearsData : undefined;

  const currentBudgetYear =
    normalizeBudgetYear(validBudgetYears?.currentBudgetYear) ?? fallbackCurrentYear;
  const targetBudgetYear = selectedYear ?? currentBudgetYear;

  const { data: status, isLoading } = useQuery(syncStatusQueryOptions(targetBudgetYear));
  const { data: personalStatus } = useQuery(personalSyncStatusQueryOptions);
  const [personalSyncMode, setPersonalSyncMode] = useState<'list' | 'detail' | null>(null);
  const [personalDetailLimit, setPersonalDetailLimit] = useState<number>(200);
  const personalStopRef = useRef(false);

  function nowTimeLabel(): string {
    return new Date().toLocaleTimeString('th-TH', { hour12: false });
  }

  function appendLog(msg: string) {
    setLogEntries((prev) => [...prev, { time: nowTimeLabel(), msg: maskPII(msg) }]);
  }

  async function runPersonalListSyncFromBrowser() {
    if (fetchMutation.isPending || personalSyncMode) return;
    personalStopRef.current = false;
    setPersonalSyncMode('list');
    setLogEntries([]);
    toast.loading('กำลังซิงก์รายชื่อประชากร…', { id: 'personal-sync' });

    try {
      let cursor = 0;
      let scanId: string | undefined;
      let batch = 0;
      let totalScanned = 0;
      let totalWritten = 0;

      while (!personalStopRef.current) {
        batch += 1;
        const res = await api.syncPersonalListBatch({
          start: cursor,
          length: 500,
          maxPages: 3,
          fullScan: true,
          ...(scanId ? { scanId } : {}),
        });
        scanId = res.scanId;
        cursor = res.nextStart;
        totalScanned += res.rowsScanned;
        totalWritten += res.rowsWritten;
        appendLog(
          `ชุดที่ ${batch} อ่านแล้ว ${cursor.toLocaleString('th-TH')} จาก ${res.recordsTotal.toLocaleString('th-TH')} คน เปลี่ยน ${res.rowsWritten} คน (colo=${res.colo})`,
        );

        if (!res.hasMore || res.completed) {
          appendLog(
            `✅ ซิงก์รายชื่อครบ ${totalScanned.toLocaleString('th-TH')} คน เปลี่ยน ${totalWritten.toLocaleString('th-TH')} คน ไม่พบในระบบ 3 หมอแล้ว ${res.deactivatedCount} คน`,
          );
          toast.success('ซิงก์รายชื่อประชากรแล้ว', { id: 'personal-sync' });
          break;
        }
      }

      if (personalStopRef.current) {
        appendLog(`⚠️ หยุดแล้ว อ่านไป ${cursor.toLocaleString('th-TH')} คน`);
        toast.info('หยุดซิงก์รายชื่อประชากรแล้ว', { id: 'personal-sync' });
      }
    } catch (err) {
      const safeMsg = maskPII(err instanceof Error ? err.message : String(err));
      appendLog(`❌ ซิงก์รายชื่อไม่สำเร็จ: ${safeMsg}`);
      toast.error(`ซิงก์รายชื่อประชากรไม่สำเร็จ: ${safeMsg}`, { id: 'personal-sync' });
    } finally {
      setPersonalSyncMode(null);
      void qc.invalidateQueries({ queryKey: ['personalSyncStatus'] });
      void qc.invalidateQueries({ queryKey: ['personalSummary'] });
      void qc.invalidateQueries({ queryKey: ['personalList'] });
    }
  }

  async function runPersonalDetailSyncFromBrowser() {
    if (fetchMutation.isPending || personalSyncMode) return;
    personalStopRef.current = false;
    setPersonalSyncMode('detail');
    setLogEntries([]);
    toast.loading(`กำลังดึงรายละเอียดประชากรไม่เกิน ${personalDetailLimit} คน…`, {
      id: 'personal-sync',
    });

    try {
      let start = 0;
      let batch = 0;
      let totalEnriched = 0;
      let totalFailed = 0;

      while (!personalStopRef.current) {
        const remaining = personalDetailLimit - totalEnriched - totalFailed;
        if (remaining <= 0) break;
        batch += 1;
        const res = await api.syncPersonalDetailBatch({
          start,
          maxModals: Math.min(15, remaining),
        });
        start = res.nextStart;
        totalEnriched += res.enrichedCount;
        totalFailed += res.failedCount;
        appendLog(
          `ชุดที่ ${batch} ดึงแล้ว ${totalEnriched} จาก ${personalDetailLimit} คน ไม่สำเร็จ ${totalFailed} คน (colo=${res.colo})`,
        );

        if (!res.hasMore) {
          appendLog(`✅ ไม่มีผู้ที่รอดึงแล้ว ดึงเพิ่ม ${totalEnriched} คน ไม่สำเร็จ ${totalFailed} คน`);
          break;
        }
      }

      if (personalStopRef.current) {
        appendLog(`⚠️ หยุดแล้ว ดึงเพิ่ม ${totalEnriched} คน`);
        toast.info(`หยุดแล้ว ดึงเพิ่ม ${totalEnriched} คน`, { id: 'personal-sync' });
      } else {
        toast.success(`ดึงรายละเอียดเพิ่ม ${totalEnriched} คนแล้ว`, {
          id: 'personal-sync',
        });
      }
    } catch (err) {
      const safeMsg = maskPII(err instanceof Error ? err.message : String(err));
      appendLog(`❌ ดึงรายละเอียดไม่สำเร็จ: ${safeMsg}`);
      toast.error(`ดึงรายละเอียดประชากรไม่สำเร็จ: ${safeMsg}`, { id: 'personal-sync' });
    } finally {
      setPersonalSyncMode(null);
      void qc.invalidateQueries({ queryKey: ['personalSyncStatus'] });
      void qc.invalidateQueries({ queryKey: ['personalSummary'] });
      void qc.invalidateQueries({ queryKey: ['personalList'] });
    }
  }

  const validStatus = status && !status.error ? status : undefined;
  const resolvedCurrentYear =
    normalizeBudgetYear(validBudgetYears?.currentBudgetYear) ??
    normalizeBudgetYear(validStatus?.currentBudgetYear) ??
    fallbackCurrentYear;

  const budgetAvailableYears = validBudgetYears?.availableYears;
  const statusAvailableYears = validStatus?.availableYears;

  const syncYears = useMemo(() => {
    const mergedAvailable = [
      ...(Array.isArray(budgetAvailableYears) ? budgetAvailableYears : []),
      ...(Array.isArray(statusAvailableYears) ? statusAvailableYears : []),
    ];
    return buildSyncBudgetYears(mergedAvailable, resolvedCurrentYear);
  }, [budgetAvailableYears, statusAvailableYears, resolvedCurrentYear]);

  function invalidateAllQueries() {
    void qc.invalidateQueries({ queryKey: ['syncStatus'] });
    void qc.invalidateQueries({ queryKey: ['budgetYears'] });
    void qc.invalidateQueries({ queryKey: ['tambons'] });
    void qc.invalidateQueries({ queryKey: ['ncds'] });
    void qc.invalidateQueries({ queryKey: ['carb'] });
    void qc.invalidateQueries({ queryKey: ['elderly'] });
  }

  const visibleLogs = useAnimatedLogs(logEntries);

  const fetchMutation = useMutation({
    mutationFn: ({ moduleKey, budgetYear }: FetchVariables) =>
      runBrowserSync({
        moduleKey,
        budgetYear,
        onLog: (entry) => {
          setLogEntries((prev) => [...prev, { time: entry.time, msg: entry.msg }]);
        },
        onProgress: (next) => {
          setProgress(next);
        },
      }),
    onMutate: ({ moduleKey, budgetYear }) => {
      setLogEntries([]);
      setProgress(null);
      const cfg = MODULES.find((m) => m.key === moduleKey);
      toast.loading(`กำลัง${describeSync(moduleKey, budgetYear)}…`, {
        id: 'sync',
        description: cfg ? `ใช้เวลาประมาณ ${cfg.estimate}` : undefined,
      });
    },
    onSuccess: (res, { moduleKey, budgetYear }) => {
      invalidateAllQueries();
      if (res.success) {
        toast.success(`${describeSync(moduleKey, budgetYear)} แล้ว`, SYNC_DONE);
      } else {
        toast.error(res.error ?? 'บางชุดข้อมูลซิงก์ไม่สำเร็จ', SYNC_DONE);
      }
    },
    onError: (err, { moduleKey, budgetYear }) => {
      const safeMessage = maskPII(err.message);
      toast.error(`${describeSync(moduleKey, budgetYear)} ไม่สำเร็จ: ${safeMessage}`, SYNC_DONE);
    },
    onSettled: () => {
      setProgress(null);
    },
  });

  const isAnySyncRunning = fetchMutation.isPending || Boolean(personalSyncMode);
  const elapsed = useElapsedSeconds(fetchMutation.isPending);
  const activeVars = fetchMutation.variables;
  const activeKey = activeVars?.moduleKey;
  const progressDetail = formatProgressDetail(progress);

  useEffect(() => {
    if (!isAnySyncRunning) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isAnySyncRunning]);

  return (
    <div className="dark [color-scheme:dark] min-h-screen bg-background text-foreground">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Header />
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <CardTitle className="text-zinc-100">ผลงานจากระบบ 3 หมอ</CardTitle>
            <div className="flex items-center gap-2">
              <Calendar className="size-4 text-zinc-400 flex-shrink-0" aria-hidden="true" />
              <select
                name="budgetYear"
                aria-label="เลือกปีงบประมาณที่จะซิงก์"
                value={targetBudgetYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                disabled={fetchMutation.isPending}
                className="h-10 sm:h-9 w-full sm:w-auto rounded-md border border-zinc-700 bg-zinc-800 px-3 text-base sm:text-sm text-zinc-100 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {syncYears.map((y) => (
                  <option key={y} value={y}>
                    ปีงบประมาณ {y}
                    {y === resolvedCurrentYear ? ' (ปัจจุบัน)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Auto-Sync target year banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-800/50 border border-zinc-800 rounded-lg px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-zinc-300">
                <Clock className="size-3.5 text-sky-400 flex-shrink-0" aria-hidden="true" />
                <span>ระบบซิงก์ปีงบประมาณ {resolvedCurrentYear} ให้เองทุกวัน เวลา 08.00 น.</span>
              </div>
              {targetBudgetYear !== resolvedCurrentYear && (
                <span className="text-amber-400">ปุ่มด้านล่างจะซิงก์ปีงบประมาณ {targetBudgetYear}</span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {MODULES.map((m) => {
                const Icon = m.icon;
                const isActive = fetchMutation.isPending && activeKey === m.key;
                return (
                  <Button
                    key={m.key}
                    variant="outline"
                    disabled={fetchMutation.isPending}
                    onClick={() =>
                      fetchMutation.mutate({ moduleKey: m.key, budgetYear: targetBudgetYear })
                    }
                    className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 hover:text-zinc-100 h-auto py-4 flex flex-col gap-2 relative"
                  >
                    <Icon className={`size-6 ${m.color}`} aria-hidden="true" />
                    <span className="text-sm font-semibold">{SYNC_NAMES[m.key]}</span>
                    {isActive && (
                      <Loader2
                        className="size-4 animate-spin motion-reduce:animate-none absolute top-2 right-2 text-zinc-400"
                        aria-hidden="true"
                      />
                    )}
                  </Button>
                );
              })}
            </div>

            {/* Live progress indicator while sync running */}
            {fetchMutation.isPending && activeVars && (
              <div
                aria-live="polite"
                className="flex flex-wrap items-center gap-3 bg-zinc-800/50 border border-zinc-800 rounded-lg px-4 py-3 text-sm"
              >
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none text-sky-400"
                  aria-hidden="true"
                />
                <span className="text-zinc-200 font-medium">
                  กำลัง{describeSync(activeVars.moduleKey, activeVars.budgetYear)}…
                </span>
                {progressDetail && <span className="text-sky-400 text-xs">{progressDetail}</span>}
                <span className="text-zinc-400 text-xs tabular-nums">{elapsed} วินาที</span>
                <span className="text-zinc-500 text-xs sm:ml-auto">
                  ใช้เวลาประมาณ {MODULES.find((m) => m.key === activeVars.moduleKey)?.estimate}{' '}
                  โปรดอย่าปิดหน้านี้
                </span>
              </div>
            )}

            {isLoading && (
              <p aria-live="polite" className="text-sm text-zinc-400">
                กำลังโหลดสถานะของปีงบประมาณ {targetBudgetYear}…
              </p>
            )}

            {status && !status.error && (
              <div className="space-y-2">
                <h3 className="text-sm text-zinc-400">
                  ข้อมูลล่าสุดของปีงบประมาณ {status.budgetYear ?? targetBudgetYear}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'] as const).map((k) => {
                    const m = status[k];
                    return (
                      <div
                        key={k}
                        className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs"
                      >
                        <div className="text-zinc-400 mb-1">{SYNC_NAMES[k]}</div>
                        <div className="text-zinc-100">{formatSyncTime(m?.updatedAt)}</div>
                        <LastStatus>{m?.lastStatus}</LastStatus>
                        {Boolean(m?.cutIdCount) && (
                          <div className="mt-1 text-amber-400">
                            ต้นทางส่งเลขประจำตัวประชาชนเต็ม 13 หลักมา{' '}
                            {m?.cutIdCount?.toLocaleString('th-TH')}&nbsp;ช่อง ระบบเก็บเพียง 8 หลักแรก
                          </div>
                        )}
                        <ColumnChanges
                          changes={m?.columnChanges}
                          budgetYear={status.budgetYear ?? targetBudgetYear}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <Terminal entries={visibleLogs} onClear={() => setLogEntries([])} />
          </CardContent>
        </Card>

        {/* The registry has no fiscal year (ADR-0008) */}
        <Card className="bg-zinc-900 border-zinc-800 mt-6">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-zinc-100 flex items-center gap-2">
                <Users className="size-5 text-sky-400" aria-hidden="true" />
                <span>ทะเบียนประชากร 3 หมอ</span>
              </CardTitle>
              <CardDescription className="text-zinc-400">
                ไม่แยกปีงบประมาณ ซิงก์รายชื่อก่อน แล้วจึงดึงรายละเอียดของแต่ละคน
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="personal-detail-limit"
                className="text-xs text-zinc-400 whitespace-nowrap"
              >
                ดึงรายละเอียดครั้งละ
              </label>
              <select
                id="personal-detail-limit"
                name="personalDetailLimit"
                value={personalDetailLimit}
                onChange={(e) => setPersonalDetailLimit(Number(e.target.value))}
                disabled={Boolean(personalSyncMode) || fetchMutation.isPending}
                className="h-10 sm:h-9 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-base sm:text-sm text-zinc-100 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <option value={100}>100 คน</option>
                <option value={200}>200 คน</option>
                <option value={500}>500 คน</option>
                <option value={1000}>1,000 คน</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {personalStatus && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs">
                    <div className="text-zinc-400">ประชากรในทะเบียน</div>
                    <div className="text-zinc-100 text-base font-bold mt-0.5 tabular-nums">
                      {personalStatus.activeCount.toLocaleString('th-TH')}
                    </div>
                    <div className="text-zinc-400 mt-0.5">
                      ต้นทางมี {personalStatus.recordsTotal.toLocaleString('th-TH')} คน
                    </div>
                  </div>
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs">
                    <div className="text-zinc-400">มีรายละเอียดแล้ว</div>
                    <div className="text-emerald-400 text-base font-bold mt-0.5 tabular-nums">
                      {personalStatus.detailSyncedCount.toLocaleString('th-TH')}
                    </div>
                    <div className="text-zinc-400 mt-0.5">
                      รอดึง {personalStatus.detailPendingCount.toLocaleString('th-TH')} คน
                    </div>
                  </div>
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs">
                    <div className="text-zinc-400">ซิงก์รายชื่อล่าสุด</div>
                    <div className="text-zinc-100 mt-1">
                      {formatSyncTime(personalStatus.lastListSyncAt)}
                    </div>
                    <div className="text-zinc-400 mt-0.5">
                      หน่วยบริการ {personalStatus.hospcodeCount} แห่ง
                    </div>
                  </div>
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs">
                    <div className="text-zinc-400">ดึงรายละเอียดล่าสุด</div>
                    <div className="text-zinc-100 mt-1">
                      {formatSyncTime(personalStatus.lastDetailSyncAt)}
                    </div>
                    <LastStatus>{personalStatus.lastStatus}</LastStatus>
                  </div>
                </div>
                {personalStatus.activeCount > 0 && (
                  <Progress
                    value={Math.round(
                      (personalStatus.detailSyncedCount / personalStatus.activeCount) * 100,
                    )}
                    className="h-1.5 bg-zinc-800"
                    aria-label="ความคืบหน้าการดึงรายละเอียดประชากร"
                  />
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={fetchMutation.isPending || Boolean(personalSyncMode)}
                onClick={() => void runPersonalListSyncFromBrowser()}
                className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 hover:text-zinc-100 gap-2"
              >
                {personalSyncMode === 'list' ? (
                  <Loader2
                    className="size-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <Users className="size-4 text-sky-400" aria-hidden="true" />
                )}
                <span>ซิงก์รายชื่อ</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={fetchMutation.isPending || Boolean(personalSyncMode)}
                onClick={() => void runPersonalDetailSyncFromBrowser()}
                className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 hover:text-zinc-100 gap-2"
              >
                {personalSyncMode === 'detail' ? (
                  <Loader2
                    className="size-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <FileSearch className="size-4 text-emerald-400" aria-hidden="true" />
                )}
                <span>ดึงรายละเอียด {personalDetailLimit.toLocaleString('th-TH')} คน</span>
              </Button>

              {personalSyncMode && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    personalStopRef.current = true;
                  }}
                  className="gap-1.5"
                >
                  <Square className="size-3.5" aria-hidden="true" />
                  <span>หยุด</span>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
