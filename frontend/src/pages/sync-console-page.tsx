import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Activity, Calendar, Clock, Salad, HeartPulse, Layers, Loader2 } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Terminal, type TerminalEntry } from '@/components/ui/terminal'
import { useAnimatedLogs } from '@/hooks/use-animated-logs'
import { useElapsedSeconds } from '@/hooks/use-elapsed-seconds'
import { api } from '@/lib/api'
import {
  buildSyncBudgetYears,
  getCurrentBudgetYear,
  normalizeBudgetYear,
} from '@/lib/budget-year'
import { budgetYearsQueryOptions, syncStatusQueryOptions } from '@/features/sync/queries'
import type { LogEntry } from '@/types/api'

interface ModuleButton {
  key: 'NCDS' | 'CARB' | 'ELDERLY' | 'ALL'
  label: string
  icon: typeof Activity
  color: string
  // Expected duration hint shown in toast while pending (seconds)
  estimate: string
}

interface FetchVariables {
  moduleKey: ModuleButton['key']
  budgetYear: string
}

const MODULES: ModuleButton[] = [
  { key: 'NCDS',    label: 'NCDs',      icon: Activity,    color: 'text-emerald-400', estimate: '10-20 วินาที' },
  { key: 'CARB',    label: 'CARB',      icon: Salad,       color: 'text-orange-400',  estimate: '10-20 วินาที' },
  { key: 'ELDERLY', label: 'ผู้สูงอายุ', icon: HeartPulse, color: 'text-violet-400',  estimate: '20-40 วินาที' },
  { key: 'ALL',     label: 'ทั้งหมด',   icon: Layers,      color: 'text-sky-400',     estimate: '60-90 วินาที' },
]

export function SyncConsolePage() {
  const qc = useQueryClient()
  const [logEntries, setLogEntries] = useState<TerminalEntry[]>([])
  const [selectedYear, setSelectedYear] = useState<string | null>(null)

  const fallbackCurrentYear = useMemo(() => getCurrentBudgetYear(), [])
  const { data: budgetYearsData } = useQuery(budgetYearsQueryOptions)
  const validBudgetYears = budgetYearsData && !budgetYearsData.error ? budgetYearsData : undefined

  const currentBudgetYear =
    normalizeBudgetYear(validBudgetYears?.currentBudgetYear) ?? fallbackCurrentYear
  const targetBudgetYear = selectedYear ?? currentBudgetYear

  const { data: status, isLoading } = useQuery(syncStatusQueryOptions(targetBudgetYear))

  const validStatus = status && !status.error ? status : undefined
  const resolvedCurrentYear =
    normalizeBudgetYear(validBudgetYears?.currentBudgetYear) ??
    normalizeBudgetYear(validStatus?.currentBudgetYear) ??
    fallbackCurrentYear
  const syncYears = useMemo(() => {
    const mergedAvailable = [
      ...(Array.isArray(validBudgetYears?.availableYears) ? validBudgetYears.availableYears : []),
      ...(Array.isArray(validStatus?.availableYears) ? validStatus.availableYears : []),
    ]
    return buildSyncBudgetYears(mergedAvailable, resolvedCurrentYear)
  }, [validBudgetYears?.availableYears, validStatus?.availableYears, resolvedCurrentYear])

  function invalidateAllQueries() {
    void qc.invalidateQueries({ queryKey: ['syncStatus'] })
    void qc.invalidateQueries({ queryKey: ['budgetYears'] })
    void qc.invalidateQueries({ queryKey: ['tambons'] })
    void qc.invalidateQueries({ queryKey: ['ncds'] })
    void qc.invalidateQueries({ queryKey: ['carb'] })
    void qc.invalidateQueries({ queryKey: ['elderly'] })
    void qc.invalidateQueries({ queryKey: ['elderlyScreened'] })
  }

  const visibleLogs = useAnimatedLogs(logEntries)

  const fetchMutation = useMutation({
    mutationFn: ({ moduleKey, budgetYear }: FetchVariables) => api.runFetch(moduleKey, budgetYear),
    onMutate: ({ moduleKey, budgetYear }) => {
      const cfg = MODULES.find((m) => m.key === moduleKey)
      toast.loading(`กำลังดึงข้อมูล ${moduleKey} (ปีงบประมาณ ${budgetYear})...`, {
        id: 'sync',
        description: cfg ? `ปกติใช้เวลา ${cfg.estimate}` : undefined,
      })
    },
    onSuccess: (res, { moduleKey, budgetYear }) => {
      const logs = Array.isArray(res.logs) ? res.logs : []
      setLogEntries(logs.map((l: LogEntry) => ({ time: l.time, msg: l.msg })))
      invalidateAllQueries()
      if (res.success) {
        toast.success(`🎉 เสร็จสิ้น ${moduleKey} (ปีงบประมาณ ${budgetYear})`, { id: 'sync' })
      } else {
        const detail = res.error ? res.error : 'มีบาง module ล้มเหลว'
        toast.error(`⚠️ ${moduleKey} (ปีงบประมาณ ${budgetYear}) — ${detail}`, { id: 'sync' })
      }
    },
    onError: (err, { moduleKey, budgetYear }) => {
      toast.error(`❌ ${moduleKey} (ปีงบประมาณ ${budgetYear}): ${err.message}`, { id: 'sync' })
    },
  })

  // Elapsed timer: ticks every second while mutation pending — proves page isn't frozen
  const elapsed = useElapsedSeconds(fetchMutation.isPending)
  const activeVars = fetchMutation.variables
  const activeKey = activeVars?.moduleKey

  return (
    <div className="dark min-h-screen bg-background text-foreground">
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
                aria-label="เลือกปีงบประมาณสำหรับ Sync"
                value={targetBudgetYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                disabled={fetchMutation.isPending}
                className="h-10 sm:h-9 w-full sm:w-auto rounded-md border border-zinc-700 bg-zinc-800 px-3 text-base sm:text-sm text-zinc-100 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {syncYears.map((y) => (
                  <option key={y} value={y}>
                    ปีงบประมาณ {y}{y === resolvedCurrentYear ? ' (ปัจจุบัน)' : ''}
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
                  Auto-Sync ทุก 6 ชม. ดึงข้อมูล{' '}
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
                const Icon = m.icon
                const isActive = fetchMutation.isPending && activeKey === m.key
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
                    <Icon className={`size-6 ${m.color}`} />
                    <span className="text-sm font-semibold">{m.label}</span>
                    {isActive && (
                      <>
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none absolute top-2 right-2 text-zinc-400" />
                        {elapsed > 0 && (
                          <span className="absolute bottom-1 right-2 text-[10px] font-mono text-zinc-400">
                            {elapsed}s
                          </span>
                        )}
                      </>
                    )}
                  </Button>
                )
              })}
            </div>

            {/* Live progress indicator while sync running — combats perceived freeze */}
            {fetchMutation.isPending && activeVars && (
              <div className="flex flex-wrap items-center gap-3 bg-zinc-800/50 border border-zinc-800 rounded-lg px-4 py-3 text-sm">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-sky-400" />
                <span className="text-zinc-200 font-medium">
                  กำลังดึงข้อมูล {activeVars.moduleKey} (ปีงบประมาณ {activeVars.budgetYear})...
                </span>
                <span className="text-zinc-400 font-mono text-xs">
                  {elapsed}s
                </span>
                <span className="text-zinc-500 text-xs sm:ml-auto">
                  {MODULES.find((m) => m.key === activeVars.moduleKey)?.estimate} · อย่าปิดหน้านี้
                </span>
              </div>
            )}

            {isLoading && (
              <p className="text-sm text-zinc-400">กำลังโหลดสถานะปีงบประมาณ {targetBudgetYear}...</p>
            )}

            {status && !status.error && (
              <div className="space-y-2">
                <div className="text-xs font-mono text-zinc-400">
                  สถานะข้อมูลปีงบประมาณ {status.budgetYear ?? targetBudgetYear}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'] as const).map((k) => {
                    const m = status[k]
                    return (
                      <div
                        key={k}
                        className="bg-zinc-800/50 border border-zinc-800 rounded-lg p-3 text-xs font-mono"
                      >
                        <div className="text-zinc-400 mb-1">{k}</div>
                        <div className="text-zinc-100">{m?.updatedAt ?? '—'}</div>
                        <div className="text-zinc-500 mt-1 text-[10px]">{m?.lastStatus}</div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <Terminal
              entries={visibleLogs}
              onClear={() => setLogEntries([])}
              title="Sync Output"
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
