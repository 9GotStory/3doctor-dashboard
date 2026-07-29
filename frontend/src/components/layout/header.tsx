import { Building2, RefreshCw, LogOut, LogIn, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react'
import { useQueryClient, useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/hooks/use-auth'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { api, clearSessionToken } from '@/lib/api'

const ROLE_CONFIG: Record<string, { label: string; ariaLabel: string; className: string }> = {
  // aria-label includes visible text + Thai context — WCAG 2.5.3 Label in Name compliance
  SUPER_ADMIN: { label: 'Admin',      ariaLabel: 'Admin (ผู้ดูแลระบบ)',     className: 'bg-violet-100 text-violet-700 hover:bg-violet-100' },
  UNIT_ADMIN:  { label: 'หัวหน้า',     ariaLabel: 'หัวหน้า (หัวหน้าหน่วย)',   className: 'bg-blue-100 text-blue-700 hover:bg-blue-100' },
  STAFF:       { label: 'เจ้าหน้าที่', ariaLabel: 'เจ้าหน้าที่',              className: 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100' },
}

export function Header() {
  const { data: user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const qc = useQueryClient()
  const isSuperAdmin = user?.role === 'SUPER_ADMIN'
  const roleConfig = user?.role ? ROLE_CONFIG[user.role] : null

  // Route-aware navigation: avoid showing nav to the page user is already on
  const onSyncPage = location.pathname === '/sync'
  const onDashboard = location.pathname === '/'
  const pageTitle = onSyncPage ? 'Sync Console' : 'Dashboard อสม.'

  // useMutation gives us isPending + mutate + onSettled for free — no manual state.
  // Pattern matches sync-console-page.tsx for consistency.
  const logoutMutation = useMutation({
    mutationFn: () => api.logout(),
    onSettled: () => {
      // best-effort — clear local session regardless of success/failure
      clearSessionToken()
      qc.clear()
      navigate('/login', { replace: true })
    },
  })

  return (
    <>
      {/* React's built-in <title> auto-places into document head.
          Placed as sibling of <header> per React docs example. */}
      <title>{`${pageTitle} — สสอ.สอง`}</title>

      <header className="flex items-start justify-between gap-2 sm:gap-3 mb-4 sm:mb-6 flex-wrap">
        <div className="min-w-0">
        <div className="flex items-center gap-2 mb-1.5">
          <Building2 className="size-4 text-primary flex-shrink-0" />
          <span className="text-xs sm:text-sm font-bold text-primary tracking-wider font-mono truncate">
            สำนักงานสาธารณสุขอำเภอสอง
          </span>
        </div>
        <h1 className="text-xl sm:text-3xl font-extrabold leading-snug">
          {pageTitle}
        </h1>
        {/* Subtitle only relevant on dashboard (sync page has its own context) */}
        {onDashboard && (
          <p className="hidden sm:block text-base text-muted-foreground mt-1">
            อำเภอสอง จังหวัดแพร่ • ปีงบประมาณ 2569
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0 mt-1 flex-wrap justify-end">
        {user && roleConfig && (
          <Badge className={roleConfig.className} aria-label={roleConfig.ariaLabel}>
            {roleConfig.label}
          </Badge>
        )}

        {/* PDPA indicator — shown only when data is masked (non-SUPER_ADMIN).
            Title attribute provides native tooltip on hover for context. */}
        {user && !isSuperAdmin && (
          <Badge
            variant="outline"
            className="border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-50"
            aria-label="ข้อมูลส่วนบุคคลถูก mask เพื่อ PDPA — นามสกุล/ชื่อผู้คัดกรองจะแสดงแบบบางส่วน"
            title="ข้อมูลส่วนบุคคลถูก mask เพื่อ PDPA — นามสกุล/ชื่อผู้คัดกรองจะแสดงแบบบางส่วน"
          >
            PDPA
          </Badge>
        )}

        {/* PDPA indicator: non-SUPER_ADMIN sees masked names — surface this so
            they understand why search-by-name doesn't work and what the *** mean. */}
        {user && !isSuperAdmin && (
          <Badge
            className="bg-amber-100 text-amber-700 hover:bg-amber-100 gap-1"
            aria-label="PDPA: ข้อมูลส่วนบุคคลถูก mask เพื่อความเป็นส่วนตัว (กฎหมาย PDPA)"
            title="ข้อมูลส่วนบุคคล (ชื่อ-นามสกุล) ถูก mask เพื่อ PDPA compliance — ติดต่อ SUPER_ADMIN หากต้องการข้อมูลเต็ม"
          >
            <ShieldCheck className="size-3" aria-hidden="true" />
            <span className="hidden sm:inline">PDPA</span>
          </Badge>
        )}

        {user && (
          <span className="text-xs text-muted-foreground hidden md:inline max-w-[180px] truncate" title={user.email}>
            {user.email}
          </span>
        )}

        {/* Route-aware nav: show "back to dashboard" when on /sync, otherwise (if admin) show "Sync Console" */}
        {user && onSyncPage && (
          <Button variant="default" size="sm" asChild className="gap-1.5">
            <Link to="/">
              <ArrowLeft className="size-4" />
              <span className="hidden sm:inline">กลับหน้าแรก</span>
            </Link>
          </Button>
        )}
        {user && isSuperAdmin && onDashboard && (
          <Button variant="default" size="sm" asChild className="gap-1.5">
            <Link to="/sync">
              <RefreshCw className="size-4" />
              <span className="hidden sm:inline">Sync Console</span>
            </Link>
          </Button>
        )}

        {user ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
            className="gap-1.5"
            title="ออกจากระบบ"
          >
            {logoutMutation.isPending ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <LogOut className="size-4" />
            )}
            <span className="hidden sm:inline">{logoutMutation.isPending ? 'กำลังออก...' : 'ออกจากระบบ'}</span>
          </Button>
        ) : (
          <Button variant="default" size="sm" asChild className="gap-1.5">
            <Link to="/login">
              <LogIn className="size-4" />
              <span>ลงชื่อเข้าใช้</span>
            </Link>
          </Button>
        )}
        </div>
      </header>
    </>
  )
}
