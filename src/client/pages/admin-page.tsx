import { useQuery } from '@tanstack/react-query';
import { Header } from '@/components/layout/header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminAuditTab } from '@/features/admin/admin-audit-tab';
import { AdminHeader } from '@/features/admin/admin-header';
import { AdminUnitsTab } from '@/features/admin/admin-units-tab';
import { AdminUsersTab } from '@/features/admin/admin-users-tab';
import { adminOverviewQueryOptions } from '@/features/admin/queries';
import { PAGE_TAB, PAGE_TABS } from '@/features/report/page-tabs';
import { REPORT_CONTENT } from '@/features/report/report-states';

const TABS = [
  ['users', 'ผู้ใช้งาน', AdminUsersTab],
  ['units', 'หน่วยบริการ', AdminUnitsTab],
  ['audit', 'บันทึกการใช้งาน', AdminAuditTab],
] as const;

export function AdminPage() {
  const { data: overview, isError, refetch } = useQuery(adminOverviewQueryOptions);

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
            <AdminHeader overview={overview} isError={isError} onRetry={() => void refetch()} />
          </div>
        </div>
      </div>
      <main id="main-content">
        <Tabs defaultValue="users" className={`${REPORT_CONTENT} gap-0 pb-16 pt-4`}>
          <TabsList aria-label="ส่วนของหน้าจัดการระบบ" className={PAGE_TABS}>
            {TABS.map(([key, name]) => (
              <TabsTrigger key={key} value={key} className={PAGE_TAB}>
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
          {TABS.map(([key, , Tab]) => (
            <TabsContent key={key} value={key} className="pt-6">
              <Tab />
            </TabsContent>
          ))}
        </Tabs>
      </main>
    </div>
  );
}
