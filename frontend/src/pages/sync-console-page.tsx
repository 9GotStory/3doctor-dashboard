import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Activity, Salad, HeartPulse, Layers, Loader2 } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Terminal, type TerminalEntry } from '@/components/ui/terminal'
import { useAnimatedLogs } from '@/hooks/use-animated-logs'
import { useElapsedSeconds } from '@/hooks/use-elapsed-seconds'
import { api } from '@/lib/api'
import { syncStatusQueryOptions } from '@/features/sync/queries'
import type { LogEntry } from '@/types/api'

interface ModuleButton {
  key: 'NCDS' | 'CARB' | 'ELDERLY' | 'ALL'
  label: string
  icon: typeof Activity
  color: string
  // Expected duration hint shown in toast while pending (seconds)
  estimate: string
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

  const { data: status, isLoading } = useQuery(syncStatusQueryOptions)

  const visibleLogs = useAnimatedLogs(logEntries, () => {
    qc.invalidateQueries({ queryKey: syncStatusQueryOptions.queryKey })
  })

  const fetchMutation = useMutation({
    mutationFn: (moduleKey: string) => api.runFetch(moduleKey),
    onMutate: (moduleKey) => {
      const cfg = MODULES.find((m) => m.key === moduleKey)
      toast.loading(`กำลังดึงข้อมูล ${moduleKey}...`, {
        id: 'sync',
        description: cfg ? `ปกติใช้เวลา ${cfg.estimate}` : undefined,
      })
    },
    onSuccess: (res, moduleKey) => {
      setLogEntries(res.logs.map((l: LogEntry) => ({ time: l.time, msg: l.msg })))
      if (res.success) {
        toast.success(`🎉 เสร็จสิ้น ${moduleKey}`, { id: 'sync' })
      } else {
        toast.error(`⚠️ ${moduleKey} — มีบาง module ล้มเหลว`, { id: 'sync' })
      }
    },
    onError: (err, moduleKey) => {
      toast.error(`❌ ${moduleKey}: ${err.message}`, { id: 'sync' })
    },
  })

  // Elapsed timer: ticks every second while mutation pending — proves page isn't frozen
  const elapsed = useElapsedSeconds(fetchMutation.isPending)
  const activeKey = fetchMutation.variables as ModuleButton['key'] | undefined

  return (
    <div className="dark min-h-screen bg-background text-foreground">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Header />
        <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader>
            <CardTitle className="text-zinc-100">Sync Console</CardTitle>
            <CardDescription className="text-zinc-400">
              ดึงข้อมูลจาก 3doctor.hss.moph.go.th — สำหรับ SUPER_ADMIN เท่านั้น
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {MODULES.map((m) => {
                const Icon = m.icon
                const isActive = activeKey === m.key
                return (
                  <Button
                    key={m.key}
                    variant="outline"
                    disabled={fetchMutation.isPending}
                    onClick={() => fetchMutation.mutate(m.key)}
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
            {fetchMutation.isPending && activeKey && (
              <div className="flex items-center gap-3 bg-zinc-800/50 border border-zinc-800 rounded-lg px-4 py-3 text-sm">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-sky-400" />
                <span className="text-zinc-200 font-medium">
                  กำลังดึงข้อมูล {activeKey}...
                </span>
                <span className="text-zinc-400 font-mono text-xs">
                  {elapsed}s
                </span>
                <span className="text-zinc-500 text-xs ml-auto">
                  {MODULES.find((m) => m.key === activeKey)?.estimate} · อย่าปิดหน้านี้
                </span>
              </div>
            )}

            {isLoading && (
              <p className="text-sm text-zinc-400">กำลังโหลดสถานะ...</p>
            )}

            {status && !status.error && (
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
