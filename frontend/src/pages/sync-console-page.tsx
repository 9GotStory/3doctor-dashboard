import { Header } from '@/components/layout/header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Activity, Salad, HeartPulse, Layers, Terminal } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { syncStatusQueryOptions } from '@/features/sync/queries'
import { useState } from 'react'
import type { LogEntry } from '@/types/api'

interface ModuleButton {
  key: 'NCDS' | 'CARB' | 'ELDERLY' | 'ALL'
  label: string
  icon: typeof Activity
  color: string
}

const MODULES: ModuleButton[] = [
  { key: 'NCDS', label: 'NCDs', icon: Activity, color: 'text-emerald-600' },
  { key: 'CARB', label: 'CARB', icon: Salad, color: 'text-orange-600' },
  { key: 'ELDERLY', label: 'ผู้สูงอายุ', icon: HeartPulse, color: 'text-violet-600' },
  { key: 'ALL', label: 'ทั้งหมด', icon: Layers, color: 'text-blue-600' },
]

export function SyncConsolePage() {
  const qc = useQueryClient()
  const [logs, setLogs] = useState<string[]>([])

  const { data: status, isLoading } = useQuery(syncStatusQueryOptions)

  const fetchMutation = useMutation({
    mutationFn: (moduleKey: string) => api.runFetch(moduleKey),
    onSuccess: async (res) => {
      setLogs(res.logs.map((l: LogEntry) => `[${l.time}] ${l.msg}`))
      // Await invalidation so mutation stays pending until refetch completes
      // (prevents UI showing "done" with stale data briefly).
      // Ref: https://tanstack.com/query/latest/docs/framework/vue/guides/invalidations-from-mutations
      await qc.invalidateQueries({ queryKey: syncStatusQueryOptions.queryKey })
    },
  })

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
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
                return (
                  <Button
                    key={m.key}
                    variant="outline"
                    disabled={fetchMutation.isPending}
                    onClick={() => fetchMutation.mutate(m.key)}
                    className="bg-zinc-800 border-zinc-700 hover:bg-zinc-700 text-zinc-100 h-auto py-4 flex flex-col gap-2"
                  >
                    <Icon className={`size-6 ${m.color}`} />
                    <span className="text-sm font-semibold">{m.label}</span>
                  </Button>
                )
              })}
            </div>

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

            {logs.length > 0 && (
              <div className="bg-black border border-zinc-800 rounded-lg p-3 max-h-96 overflow-y-auto">
                <div className="flex items-center gap-2 text-xs text-zinc-500 mb-2 pb-2 border-b border-zinc-800">
                  <Terminal className="size-3" />
                  Terminal
                </div>
                <pre className="text-xs font-mono text-emerald-400 whitespace-pre-wrap overflow-x-auto">
                  {logs.join('\n')}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
