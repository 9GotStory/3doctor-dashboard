import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Activity, Salad, HeartPulse } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { NcdsDashboard } from '@/features/ncds/ncds-dashboard'
import { CarbDashboard } from '@/features/carb/carb-dashboard'
import { ElderlyDashboard } from '@/features/elderly/elderly-dashboard'

export function DashboardPage() {
  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Header />
        <Tabs defaultValue="ncds" className="bg-card border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <TabsList className="bg-transparent border-b rounded-none p-0 h-auto flex w-max">
              <TabsTrigger value="ncds" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <Activity className="size-5" />
                <span>NCDs</span>
              </TabsTrigger>
              <TabsTrigger value="carb" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <Salad className="size-5" />
                <span>คาร์บ</span>
              </TabsTrigger>
              <TabsTrigger value="elderly" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <HeartPulse className="size-5" />
                <span>ผู้สูงอายุ</span>
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="ncds" className="p-4 sm:p-6 mt-0">
            <NcdsDashboard />
          </TabsContent>
          <TabsContent value="carb" className="p-4 sm:p-6 mt-0">
            <CarbDashboard />
          </TabsContent>
          <TabsContent value="elderly" className="p-4 sm:p-6 mt-0">
            <ElderlyDashboard />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
