import { maskPII } from '@shared/index';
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
import { api } from '@/lib/api';
import { buildSyncBudgetYears, getCurrentBudgetYear, normalizeBudgetYear } from '@/lib/budget-year';
import { runBrowserSync, type SyncProgress } from '@/lib/sync-client';

interface ModuleButton {
  key: 'NCDS' | 'CARB' | 'ELDERLY' | 'ALL';
  label: string;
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
    label: 'NCDs',
    icon: Activity,
    color: 'text-emerald-400',
    estimate: '10-20 วินาที',
  },
  {
    key: 'CARB',
    label: 'CARB',
    icon: Salad,
    color: 'text-orange-400',
    estimate: '10-20 วินาที',
  },
  {
    key: 'ELDERLY',
    label: 'ผู้สูงอายุ',
    icon: HeartPulse,
    color: 'text-violet-400',
    estimate: '20-40 วินาที',
  },
  {
    key: 'ALL',
    label: 'ทั้งหมด',
    icon: Layers,
    color: 'text-sky-400',
    estimate: '60-90 วินาที',
  },
];

function formatProgressDetail(progress: SyncProgress | null): string | null {
  if (!progress) return null;
  const parts: string[] = [
    `${progress.moduleKey} (${progress.moduleIndex}/${progress.moduleTotal})`,
  ];
  if (progress.phase === 'uploading' && progress.chunkIndex && progress.chunkTotal) {
    parts.push(`ชุดที่ ${progress.chunkIndex}/${progress.chunkTotal}`);
  } else if (progress.phase === 'fetching') {
    parts.push('ดึงไฟล์จาก 3doctor');
  } else if (progress.phase === 'parsing') {
    parts.push('แปลงไฟล์ Excel');
  } else if (progress.phase === 'touching') {
    parts.push('ตรวจสอบความเปลี่ยนแปลง');
  } else if (progress.phase === 'committing') {
    parts.push('กำลังบันทึก D1');
  }
  if (progress.colo) {
    parts.push(`colo=${progress.colo}`);
  }
  return parts.join(' · ');
}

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
    toast.loading('กำลังซิงก์รายชื่อประชากร (Stage 1)...', { id: 'personal-sync' });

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
          `⏳ [PERSONAL Stage 1] ชุด #${batch}: ${cursor.toLocaleString('th-TH')}/${res.recordsTotal.toLocaleString('th-TH')} (+${res.rowsWritten} อัปเดต, ${res.rowsSkipped} คงเดิม, colo=${res.colo})`,
        );

        if (!res.hasMore || res.completed) {
          appendLog(
            `✅ ซิงก์รายชื่อประชากรเสร็จสิ้น (${totalScanned.toLocaleString('th-TH')} ราย, อัปเดต ${totalWritten.toLocaleString('th-TH')} ราย, ปิดใช้งาน ${res.deactivatedCount} ราย)`,
          );
          toast.success('🎉 ซิงก์รายชื่อประชากร (Stage 1) เสร็จสิ้น', { id: 'personal-sync' });
          break;
        }
      }

      if (personalStopRef.current) {
        appendLog(`⚠️ หยุดชั่วคราวที่ offset=${cursor}`);
        toast.info('หยุดซิงก์รายชื่อประชากรชั่วคราวแล้ว', { id: 'personal-sync' });
      }
    } catch (err) {
      const safeMsg = maskPII(err instanceof Error ? err.message : String(err));
      appendLog(`❌ ซิงก์รายชื่อประชากรล้มเหลว: ${safeMsg}`);
      toast.error(`❌ ซิงก์รายชื่อประชากรล้มเหลว: ${safeMsg}`, { id: 'personal-sync' });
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
    toast.loading(`กำลังดึงรายละเอียดประชากร (สูงสุด ${personalDetailLimit} ราย)...`, {
      id: 'personal-sync',
    });

    try {
      let cursor = 0;
      let batch = 0;
      let totalEnriched = 0;
      let totalSkipped = 0;

      while (!personalStopRef.current && totalEnriched < personalDetailLimit) {
        batch += 1;
        const remaining = Math.min(15, personalDetailLimit - totalEnriched);
        const res = await api.syncPersonalDetailBatch({
          start: cursor,
          length: 500,
          maxModals: Math.max(1, remaining),
        });
        cursor = res.nextStart;
        totalEnriched += res.enrichedCount;
        totalSkipped += res.skippedCount;
        appendLog(
          `⏳ [PERSONAL Stage 2] ชุด #${batch}: ดึงรายละเอียดแล้ว +${res.enrichedCount} (รวม ${totalEnriched}/${personalDetailLimit}), ข้าม ${totalSkipped}, offset=${cursor}/${res.recordsTotal} (colo=${res.colo})`,
        );

        if (!res.hasMore) {
          appendLog(`✅ สแกนครบทุกรายการแล้ว (ดึงรายละเอียดเพิ่ม ${totalEnriched} ราย)`);
          break;
        }
      }

      if (personalStopRef.current) {
        appendLog(`⚠️ หยุดชั่วคราว (ดึงรายละเอียดเพิ่มแล้ว ${totalEnriched} ราย)`);
        toast.info(`หยุดชั่วคราวแล้ว (เก็บเพิ่ม ${totalEnriched} ราย)`, { id: 'personal-sync' });
      } else {
        toast.success(`🎉 ดึงรายละเอียดประชากรเพิ่ม ${totalEnriched} รายเรียบร้อย`, {
          id: 'personal-sync',
        });
      }
    } catch (err) {
      const safeMsg = maskPII(err instanceof Error ? err.message : String(err));
      appendLog(`❌ ดึงรายละเอียดประชากรล้มเหลว: ${safeMsg}`);
      toast.error(`❌ ดึงรายละเอียดประชากรล้มเหลว: ${safeMsg}`, { id: 'personal-sync' });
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
    void qc.invalidateQueries({ queryKey: ['elderlyScreened'] });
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
      toast.loading(`กำลังดึงข้อมูล ${moduleKey} (ปีงบประมาณ ${budgetYear})...`, {
        id: 'sync',
        description: cfg ? `ปกติใช้เวลา ${cfg.estimate}` : undefined,
      });
    },
    onSuccess: (res, { moduleKey, budgetYear }) => {
      invalidateAllQueries();
      if (res.success) {
        toast.success(`🎉 เสร็จสิ้น ${moduleKey} (ปีงบประมาณ ${budgetYear})`, { id: 'sync' });
      } else {
        const detail = res.error ? res.error : 'มีบาง module ล้มเหลว';
        toast.error(`⚠️ ${moduleKey} (ปีงบประมาณ ${budgetYear}) — ${detail}`, { id: 'sync' });
      }
    },
    onError: (err, { moduleKey, budgetYear }) => {
      const safeMessage = maskPII(err.message);
      toast.error(`❌ ${moduleKey} (ปีงบประมาณ ${budgetYear}): ${safeMessage}`, { id: 'sync' });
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
        <Header budgetYear={targetBudgetYear} />
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-zinc-100">Sync Console</CardTitle>
              <CardDescription className="text-zinc-400">
                ดึงข้อมูลจาก 3doctor.hss.moph.go.th — สำหรับ SUPER_ADMIN เท่านั้น
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Calendar className="size-4 text-zinc-400 flex-shrink-0" aria-hidden="true" />
              <select
                name="budgetYear"
                aria-label="เลือกปีงบประมาณสำหรับ Sync"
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
                <span>
                  Auto-Sync ทุกวัน (08:00 น.) ดึงข้อมูล{' '}
                  <strong className="text-zinc-100 font-semibold">
                    ปีงบประมาณ {resolvedCurrentYear}
                  </strong>{' '}
                  อัตโนมัติ (เปลี่ยนปีอัตโนมัติ 1 ต.ค.)
                </span>
              </div>
              {targetBudgetYear !== resolvedCurrentYear && (
                <span className="font-mono text-amber-400">
                  กำลังเลือก Manual Sync ปี {targetBudgetYear}
                </span>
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
                    className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 h-auto py-4 flex flex-col gap-2 relative"
                  >
                    <Icon className={`size-6 ${m.color}`} aria-hidden="true" />
                    <span className="text-sm font-semibold">{m.label}</span>
                    {isActive && (
                      <>
                        <Loader2
                          className="size-4 animate-spin motion-reduce:animate-none absolute top-2 right-2 text-zinc-400"
                          aria-hidden="true"
                        />
                        {elapsed > 0 && (
                          <span className="absolute bottom-1 right-2 text-[10px] font-mono text-zinc-400">
                            {elapsed}s
                          </span>
                        )}
                      </>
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
                  กำลังดึงข้อมูล {activeVars.moduleKey} (ปีงบประมาณ {activeVars.budgetYear})…
                </span>
                {progressDetail && (
                  <span className="text-sky-400 font-mono text-xs">{progressDetail}</span>
                )}
                <span className="text-zinc-400 font-mono text-xs tabular-nums">{elapsed}s</span>
                <span className="text-zinc-500 text-xs sm:ml-auto">
                  {MODULES.find((m) => m.key === activeVars.moduleKey)?.estimate} · อย่าปิดหน้านี้
                </span>
              </div>
            )}

            {isLoading && (
              <p aria-live="polite" className="text-sm text-zinc-400">
                กำลังโหลดสถานะปีงบประมาณ {targetBudgetYear}…
              </p>
            )}

            {status && !status.error && (
              <div className="space-y-2">
                <div className="text-xs font-mono text-zinc-400">
                  สถานะข้อมูลปีงบประมาณ {status.budgetYear ?? targetBudgetYear}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'] as const).map((k) => {
                    const m = status[k];
                    return (
                      <div
                        key={k}
                        className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs font-mono"
                      >
                        <div className="text-zinc-400 mb-1">{k}</div>
                        <div className="text-zinc-100">{m?.updatedAt ?? '—'}</div>
                        <div className="text-zinc-500 mt-1 text-[10px]">{m?.lastStatus}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <Terminal entries={visibleLogs} onClear={() => setLogEntries([])} title="Sync Output" />
          </CardContent>
        </Card>

        {/* Master Personal Registry Sync Card (Non-Fiscal-Year, ADR-0008) */}
        <Card className="bg-zinc-900 border-zinc-800 mt-6">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-zinc-100 flex items-center gap-2">
                <Users className="size-5 text-sky-400" aria-hidden="true" />
                <span>ทะเบียนประชากร 3หมอ (Master — ไม่แยกปีงบประมาณ)</span>
              </CardTitle>
              <CardDescription className="text-zinc-400">
                ซิงก์ 2 ระยะ (Stage 1 รายชื่อทั้งหมด + Stage 2 รายละเอียดสังกัดหน่วยบริการ / 3 หมอ / 7 กลุ่มโรค)
                — เข้ารหัสเลขบัตรฯ AES-256-GCM
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="personal-detail-limit"
                className="text-xs text-zinc-400 whitespace-nowrap"
              >
                จำนวน Stage 2 ต่อรอบ:
              </label>
              <select
                id="personal-detail-limit"
                name="personalDetailLimit"
                value={personalDetailLimit}
                onChange={(e) => setPersonalDetailLimit(Number(e.target.value))}
                disabled={Boolean(personalSyncMode) || fetchMutation.isPending}
                className="h-10 sm:h-9 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-base sm:text-sm text-zinc-100 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <option value={100}>100 ราย</option>
                <option value={200}>200 ราย</option>
                <option value={500}>500 ราย</option>
                <option value={1000}>1,000 ราย</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {personalStatus && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs font-mono">
                    <div className="text-zinc-400">ประชากร (Active)</div>
                    <div className="text-zinc-100 text-base font-bold mt-0.5 tabular-nums">
                      {personalStatus.activeCount.toLocaleString('th-TH')}
                    </div>
                    <div className="text-zinc-500 text-[10px] mt-0.5">
                      ต้นทางล่าสุด: {personalStatus.recordsTotal.toLocaleString('th-TH')}
                    </div>
                  </div>
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs font-mono">
                    <div className="text-zinc-400">ดึงรายละเอียดแล้ว</div>
                    <div className="text-emerald-400 text-base font-bold mt-0.5 tabular-nums">
                      {personalStatus.detailSyncedCount.toLocaleString('th-TH')}
                    </div>
                    <div className="text-zinc-500 text-[10px] mt-0.5">
                      รอดึง: {personalStatus.detailPendingCount.toLocaleString('th-TH')} ราย
                    </div>
                  </div>
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs font-mono">
                    <div className="text-zinc-400">ซิงก์รายชื่อล่าสุด</div>
                    <div className="text-zinc-100 mt-1">{personalStatus.lastListSyncAt}</div>
                    <div className="text-zinc-500 text-[10px] mt-0.5">
                      หน่วยบริการ: {personalStatus.hospcodeCount} แห่ง
                    </div>
                  </div>
                  <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs font-mono">
                    <div className="text-zinc-400">ซิงก์รายละเอียดล่าสุด</div>
                    <div className="text-zinc-100 mt-1">{personalStatus.lastDetailSyncAt}</div>
                    <div className="text-zinc-500 text-[10px] mt-0.5 truncate">
                      {personalStatus.lastStatus}
                    </div>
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
                className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 gap-2"
              >
                {personalSyncMode === 'list' ? (
                  <Loader2
                    className="size-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <Users className="size-4 text-sky-400" aria-hidden="true" />
                )}
                <span>ซิงก์รายชื่อประชากร (Stage 1)</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={fetchMutation.isPending || Boolean(personalSyncMode)}
                onClick={() => void runPersonalDetailSyncFromBrowser()}
                className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 gap-2"
              >
                {personalSyncMode === 'detail' ? (
                  <Loader2
                    className="size-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <FileSearch className="size-4 text-emerald-400" aria-hidden="true" />
                )}
                <span>ดึงรายละเอียดเพิ่ม ({personalDetailLimit} ราย · Stage 2)</span>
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
                  <span>หยุดชั่วคราว</span>
                </Button>
              )}
            </div>

            <div className="bg-zinc-800/50 border border-zinc-800 rounded-lg px-4 py-2.5 text-xs text-zinc-400 font-mono">
              💡 Backfill เต็มครั้งแรกหรืออัปเดตรายวันแนะนำรันผ่าน Thailand Runner:{' '}
              <span className="text-zinc-200">
                node scripts/th-sync-runner.mjs --module PERSONAL --detail-limit 2000
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
