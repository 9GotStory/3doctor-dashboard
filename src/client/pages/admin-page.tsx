import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Building2, ClipboardList, MapPin, RefreshCw, Users } from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminAreasTab } from '@/features/admin/admin-areas-tab';
import { AdminAuditTab } from '@/features/admin/admin-audit-tab';
import { AdminUnitsTab } from '@/features/admin/admin-units-tab';
import { AdminUsersTab } from '@/features/admin/admin-users-tab';
import { adminOverviewQueryOptions } from '@/features/admin/queries';

export function AdminPage() {
  const { data: overview, isPending, isError, refetch } = useQuery(adminOverviewQueryOptions);

  const kpis = overview
    ? [
        {
          label: 'ผู้ใช้งานที่เปิดอยู่',
          value: `${overview.activeUsers.toLocaleString('th-TH')} / ${overview.totalUsers.toLocaleString('th-TH')}`,
          sub: 'บัญชี Google ที่ได้รับสิทธิ์',
          icon: Users,
        },
        {
          label: 'หน่วยบริการมีรหัส 9 หลัก',
          value: `${overview.unitsWithHospcode9.toLocaleString('th-TH')} / ${overview.activeUnits.toLocaleString('th-TH')}`,
          sub:
            overview.unmappedHospcodes.length > 0
              ? `รอจับคู่ ${overview.unmappedHospcodes.length.toLocaleString('th-TH')} รหัสในทะเบียนประชากร`
              : 'จับคู่ครบพร้อมใช้บน /personal',
          icon: Building2,
        },
        {
          label: 'หมู่บ้านที่ผูกหน่วยแล้ว',
          value: `${overview.mappedVillages.toLocaleString('th-TH')} / ${overview.totalVillages.toLocaleString('th-TH')}`,
          sub: 'พื้นที่รับผิดชอบ อ.สอง (8 ตำบล)',
          icon: MapPin,
        },
        {
          label: 'บันทึกการใช้งาน (7 วัน)',
          value: overview.recentAuditCount.toLocaleString('th-TH'),
          sub: 'ประวัติตรวจสอบย้อนหลัง (Audit Log)',
          icon: ClipboardList,
        },
      ]
    : [];

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6 space-y-5">
        <Header />

        <main className="space-y-5">
          {isPending ? (
            <div
              className="grid grid-cols-2 lg:grid-cols-4 gap-3"
              role="status"
              aria-label="กำลังโหลดข้อมูลสรุป"
            >
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-xl" />
              ))}
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
                <span>โหลดข้อมูลสรุปภาพรวมไม่สำเร็จ</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                className="gap-1.5 h-10 sm:h-9"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>ลองใหม่</span>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {kpis.map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <Card key={kpi.label}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">
                          {kpi.label}
                        </span>
                        <Icon className="size-4 text-primary flex-shrink-0" aria-hidden="true" />
                      </div>
                      <p className="text-xl sm:text-2xl font-bold mt-1.5 tabular-nums">
                        {kpi.value}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate" title={kpi.sub}>
                        {kpi.sub}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          <div className="bg-card border rounded-2xl overflow-hidden">
            <Tabs defaultValue="users" className="w-full">
              <div className="border-b px-3 sm:px-4 pt-2 overflow-x-auto">
                <TabsList className="w-max sm:w-auto justify-start bg-transparent p-0 h-auto gap-1">
                  <TabsTrigger
                    value="users"
                    className="gap-1.5 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 py-2.5"
                  >
                    <Users className="size-4" aria-hidden="true" />
                    <span>ผู้ใช้งาน</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="units"
                    className="gap-1.5 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 py-2.5"
                  >
                    <Building2 className="size-4" aria-hidden="true" />
                    <span>หน่วยบริการ</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="areas"
                    className="gap-1.5 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 py-2.5"
                  >
                    <MapPin className="size-4" aria-hidden="true" />
                    <span>พื้นที่อำเภอสอง</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="audit"
                    className="gap-1.5 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 py-2.5"
                  >
                    <ClipboardList className="size-4" aria-hidden="true" />
                    <span>บันทึกการใช้งาน</span>
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="users" className="p-4 sm:p-6 mt-0">
                <AdminUsersTab />
              </TabsContent>
              <TabsContent value="units" className="p-4 sm:p-6 mt-0">
                <AdminUnitsTab />
              </TabsContent>
              <TabsContent value="areas" className="p-4 sm:p-6 mt-0">
                <AdminAreasTab />
              </TabsContent>
              <TabsContent value="audit" className="p-4 sm:p-6 mt-0">
                <AdminAuditTab />
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>
    </div>
  );
}
