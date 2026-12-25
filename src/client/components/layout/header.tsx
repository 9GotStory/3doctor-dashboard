import { isDistrictRole, ROLES } from '@shared/index';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { PageTitle } from '@/components/page-title';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { api } from '@/lib/api';
import { clearReturnPath } from '@/lib/return-path';
import { cn } from '@/lib/utils';

const ROLE_CONFIG: Record<string, { label: string; ariaLabel: string; className: string }> = {
  // aria-label includes visible text + Thai context — WCAG 2.5.3 Label in Name compliance
  SUPER_ADMIN: {
    label: 'Super Admin',
    ariaLabel: 'Super Admin (ผู้ดูแลระบบ สสอ.สอง)',
    className: 'bg-violet-100 text-violet-700 hover:bg-violet-100',
  },
  ADMIN: {
    label: 'Admin',
    ariaLabel: 'Admin (เจ้าหน้าที่ สสอ.สอง)',
    className: 'bg-indigo-100 text-indigo-700 hover:bg-indigo-100',
  },
  UNIT_ADMIN: {
    label: 'หัวหน้า',
    ariaLabel: 'หัวหน้า (หัวหน้าหน่วย)',
    className: 'bg-blue-100 text-blue-700 hover:bg-blue-100',
  },
  STAFF: {
    label: 'เจ้าหน้าที่',
    ariaLabel: 'เจ้าหน้าที่',
    className: 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100',
  },
};

const DASHBOARD_NAMES = { heading: 'ติดตามงาน 3 หมอ', tabTitle: 'แดชบอร์ด' };
const PAGE_NAMES: Record<string, { heading: string; tabTitle: string }> = {
  '/personal': { heading: 'ทะเบียนประชากร 3หมอ', tabTitle: 'ข้อมูลประชากร' },
  '/admin': { heading: 'จัดการระบบ', tabTitle: 'จัดการระบบ' },
  '/sync': { heading: 'Sync Console', tabTitle: 'Sync Console' },
};

/** Controls on the dark `/` masthead (DESIGN.md §2.5); the other pages keep the light header. */
const MASTHEAD_BUTTON =
  'border border-kram-edge bg-kram-line text-white shadow-none hover:bg-white hover:text-kram focus-visible:border-white focus-visible:ring-white/60';
const MASTHEAD_BADGE = 'bg-kram-line text-white hover:bg-kram-line text-sm font-medium';

export function Header() {
  const { data: user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
  const canViewPersonal = isDistrictRole(user);
  const roleConfig = user?.role ? ROLE_CONFIG[user.role] : null;

  // Route-aware navigation: avoid showing nav to the page user is already on
  const onSyncPage = location.pathname === '/sync';
  const onPersonalPage = location.pathname === '/personal';
  const onAdminPage = location.pathname === '/admin';
  const onDashboard = location.pathname === '/';
  const page = PAGE_NAMES[location.pathname] ?? DASHBOARD_NAMES;
  const navButtonClass = cn('gap-1.5 h-10 sm:h-8', onDashboard && [MASTHEAD_BUTTON, 'sm:h-9']);

  const logoutMutation = useMutation({
    mutationFn: () => api.logout(),
    onSettled: async () => {
      await qc.cancelQueries();
      await navigate('/login', { replace: true });
      // After navigating, so a late 401 from the ended session cannot store this page again.
      clearReturnPath();
      qc.clear();
    },
  });

  return (
    <>
      <PageTitle page={page.tabTitle} />

      <header
        className={cn(
          'flex justify-between gap-2 sm:gap-3 flex-wrap',
          onDashboard ? 'items-center py-3' : 'items-start mb-4 sm:mb-6',
        )}
      >
        <div className="min-w-0">
          {onDashboard ? (
            <div className="flex flex-wrap items-baseline gap-x-2.5">
              <h1 className="text-lg font-bold leading-snug">{page.heading}</h1>
              <p className="text-[15px] text-kram-pale">สสอ.สอง จังหวัดแพร่</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-1.5">
                <Building2 className="size-4 text-primary flex-shrink-0" aria-hidden="true" />
                <span className="text-xs sm:text-sm font-bold text-primary tracking-wider font-mono truncate">
                  สำนักงานสาธารณสุขอำเภอสอง
                </span>
              </div>
              <h1 className="text-xl sm:text-3xl font-extrabold leading-snug text-balance">
                {page.heading}
              </h1>
            </>
          )}
          {onPersonalPage && (
            <p className="hidden sm:block text-base text-muted-foreground mt-1">
              อำเภอสอง จังหวัดแพร่ • สำหรับเจ้าหน้าที่ สสอ.สอง (อ่านอย่างเดียว)
            </p>
          )}
          {onAdminPage && (
            <p className="hidden sm:block text-base text-muted-foreground mt-1">
              อำเภอสอง จังหวัดแพร่ • จัดการผู้ใช้งาน หน่วยบริการ พื้นที่รับผิดชอบ และบันทึกการใช้งาน
            </p>
          )}
        </div>

        <div
          className={cn(
            'flex items-center gap-2 flex-wrap',
            onDashboard ? 'min-w-0' : 'flex-shrink-0 justify-end mt-1',
          )}
        >
          {user && roleConfig && (
            <Badge
              className={onDashboard ? MASTHEAD_BADGE : roleConfig.className}
              aria-label={roleConfig.ariaLabel}
            >
              {roleConfig.label}
            </Badge>
          )}

          {user && !canViewPersonal && (
            <Badge
              className={cn(
                'gap-1',
                onDashboard ? MASTHEAD_BADGE : 'bg-amber-100 text-amber-700 hover:bg-amber-100',
              )}
              aria-label="PDPA: ข้อมูลส่วนบุคคลถูก mask เพื่อความเป็นส่วนตัว (กฎหมาย PDPA)"
              title="ข้อมูลส่วนบุคคล (ชื่อ-นามสกุล) ถูก mask เพื่อ PDPA compliance — ติดต่อเจ้าหน้าที่ สสอ.สอง หากต้องการข้อมูลเต็ม"
            >
              <ShieldCheck className="size-3" aria-hidden="true" />
              <span>PDPA</span>
            </Badge>
          )}

          {user && (
            <span
              className={cn(
                'hidden md:inline max-w-[180px] truncate',
                onDashboard ? 'text-sm text-kram-pale' : 'text-xs text-muted-foreground',
              )}
              title={user.email}
            >
              {user.email}
            </span>
          )}

          <nav aria-label="เมนูหลัก" className="flex items-center gap-2 flex-wrap">
            {user && (onSyncPage || onPersonalPage || onAdminPage) && (
              <Button variant="default" size="sm" asChild className={navButtonClass}>
                <Link to="/" title="กลับหน้าแรก">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">กลับหน้าแรก</span>
                </Link>
              </Button>
            )}
            {user && canViewPersonal && !onPersonalPage && (
              <Button variant="outline" size="sm" asChild className={navButtonClass}>
                <Link to="/personal" title="ข้อมูลประชากร">
                  <Users className="size-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">ข้อมูลประชากร</span>
                </Link>
              </Button>
            )}
            {user && isSuperAdmin && !onAdminPage && (
              <Button variant="outline" size="sm" asChild className={navButtonClass}>
                <Link to="/admin" title="จัดการระบบ">
                  <Settings className="size-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">จัดการระบบ</span>
                </Link>
              </Button>
            )}
            {user && isSuperAdmin && !onSyncPage && (
              <Button variant="default" size="sm" asChild className={navButtonClass}>
                <Link to="/sync" title="Sync Console">
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Sync Console</span>
                </Link>
              </Button>
            )}
          </nav>

          {user ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => logoutMutation.mutate()}
              disabled={logoutMutation.isPending}
              className={navButtonClass}
              title="ออกจากระบบ"
            >
              {logoutMutation.isPending ? (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <LogOut className="size-4" aria-hidden="true" />
              )}
              <span className="sr-only sm:not-sr-only">
                {logoutMutation.isPending ? 'กำลังออก…' : 'ออกจากระบบ'}
              </span>
            </Button>
          ) : (
            <Button variant="default" size="sm" asChild className="gap-1.5">
              <Link to="/login">
                <LogIn className="size-4" aria-hidden="true" />
                <span>ลงชื่อเข้าใช้</span>
              </Link>
            </Button>
          )}
        </div>
      </header>
    </>
  );
}
