import { isDistrictRole, ROLES, type Role } from '@shared/index';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { PageTitle } from '@/components/page-title';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { nameRole } from '@/features/admin/accounts';
import { useAuth } from '@/hooks/use-auth';
import { api } from '@/lib/api';
import { clearReturnPath } from '@/lib/return-path';
import { cn } from '@/lib/utils';

const ROLE_BADGES: Record<Role, string> = {
  SUPER_ADMIN: 'bg-violet-100 text-violet-700 hover:bg-violet-100',
  ADMIN: 'bg-indigo-100 text-indigo-700 hover:bg-indigo-100',
  UNIT_ADMIN: 'bg-blue-100 text-blue-700 hover:bg-blue-100',
  STAFF: 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100',
};

const DASHBOARD_NAMES = { heading: 'ติดตามงาน 3 หมอ', tabTitle: 'แดชบอร์ด' };
const PAGE_NAMES: Record<string, { heading: string; tabTitle: string }> = {
  '/personal': { heading: 'ทะเบียนประชากร 3 หมอ', tabTitle: 'ข้อมูลประชากร' },
  '/admin': { heading: 'จัดการระบบ', tabTitle: 'จัดการระบบ' },
  '/sync': { heading: 'ซิงก์ข้อมูล', tabTitle: 'ซิงก์ข้อมูล' },
};

/** Controls on the dark masthead of `/`, `/personal` and `/admin` (DESIGN.md §2.5). */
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

  // Route-aware navigation: avoid showing nav to the page user is already on
  const onSyncPage = location.pathname === '/sync';
  const onPersonalPage = location.pathname === '/personal';
  const onAdminPage = location.pathname === '/admin';
  const isMasthead = location.pathname === '/' || onPersonalPage || onAdminPage;
  const page = PAGE_NAMES[location.pathname] ?? DASHBOARD_NAMES;
  const navButtonClass = cn('gap-1.5 h-10 sm:h-8', isMasthead && [MASTHEAD_BUTTON, 'sm:h-9']);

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
          isMasthead ? 'items-center py-3' : 'items-start mb-4 sm:mb-6',
        )}
      >
        <div className="min-w-0">
          {isMasthead ? (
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
        </div>

        <div
          className={cn(
            'flex min-w-0 items-center gap-2 flex-wrap',
            !isMasthead && 'justify-end mt-1',
          )}
        >
          {user?.role && (
            <Badge className={isMasthead ? MASTHEAD_BADGE : ROLE_BADGES[user.role]}>
              {nameRole(user.role)}
            </Badge>
          )}

          {user && (
            <span
              className={cn(
                'hidden md:inline max-w-[180px] truncate',
                isMasthead ? 'text-sm text-kram-pale' : 'text-xs text-muted-foreground',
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
                <Link to="/sync" title="ซิงก์ข้อมูล">
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">ซิงก์ข้อมูล</span>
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
                <span>เข้าสู่ระบบ</span>
              </Link>
            </Button>
          )}
        </div>
      </header>
    </>
  );
}
