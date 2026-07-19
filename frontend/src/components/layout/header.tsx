import { Building2, Clock, RefreshCw, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/hooks/use-auth'
import { useNavigate } from 'react-router-dom'
import { api } from '@/lib/api'

export function Header({ updatedAt }: { updatedAt?: string }) {
  const { data: user } = useAuth()
  const navigate = useNavigate()
  const isSuperAdmin = user?.role === 'SUPER_ADMIN'

  async function handleLogout() {
    try {
      await api.logout()
    } finally {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(window as any).google?.accounts?.id?.disableAutoSelect?.()
    }
    navigate('/login')
  }

  return (
    <header className="flex items-start justify-between gap-3 mb-6 flex-wrap">
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <Building2 className="size-4 text-primary flex-shrink-0" />
          <span className="text-sm font-bold text-primary tracking-wider font-mono">
            สำนักงานสาธารณสุขอำเภอสอง
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold leading-snug">
          Dashboard อสม.
        </h1>
        <p className="text-base text-muted-foreground mt-1">
          อำเภอสอง จังหวัดแพร่ • ปีงบประมาณ 2569
        </p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0 mt-1">
        {updatedAt && (
          <div className="flex items-center gap-2 bg-card border rounded-xl px-4 py-2.5 font-mono text-muted-foreground">
            <Clock className="size-4 text-primary" />
            <span className="font-semibold text-foreground">{updatedAt}</span>
          </div>
        )}
        {user && (
          <Badge variant="secondary" className="hidden sm:inline-flex">
            {user.email}
          </Badge>
        )}
        {isSuperAdmin && (
          <Button asChild variant="default" size="sm">
            <a href="/sync">
              <RefreshCw className="size-4" />
              <span className="hidden sm:inline">Sync Console</span>
            </a>
          </Button>
        )}
        {user && (
          <Button variant="outline" size="icon" onClick={handleLogout} title="Logout">
            <LogOut className="size-4" />
          </Button>
        )}
      </div>
    </header>
  )
}
