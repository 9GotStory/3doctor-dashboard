import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Activity, Salad, HeartPulse } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { NcdsDashboard } from '@/features/ncds/ncds-dashboard'
import { CarbDashboard } from '@/features/carb/carb-dashboard'
import { ElderlyDashboard } from '@/features/elderly/elderly-dashboard'

export function DashboardPage() {
  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-screen-xl mx-auto px-4 py-6">
        <Header />
        <Tabs defaultValue="ncds" className="bg-card border rounded-2xl overflow-hidden">
          <TabsList className="bg-transparent border-b rounded-none p-0 h-auto">
            <TabsTrigger value="ncds" className="gap-2 px-5 py-4 rounded-none">
              <Activity className="size-5" />
              ต่อสู้โรค NCDs
            </TabsTrigger>
            <TabsTrigger value="carb" className="gap-2 px-5 py-4 rounded-none">
              <Salad className="size-5" />
              ชวนนับคาร์บ
            </TabsTrigger>
            <TabsTrigger value="elderly" className="gap-2 px-5 py-4 rounded-none">
              <HeartPulse className="size-5" />
              ผู้สูงอายุ
            </TabsTrigger>
          </TabsList>
          <TabsContent value="ncds" className="p-6 mt-0">
            <NcdsDashboard />
          </TabsContent>
          <TabsContent value="carb" className="p-6 mt-0">
            <CarbDashboard />
          </TabsContent>
          <TabsContent value="elderly" className="p-6 mt-0">
            <ElderlyDashboard />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
