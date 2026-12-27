import type { AuthUser } from '@fundmanager/contracts'
import { MonitorSmartphone, ShieldCheck, UserRound } from 'lucide-react'
import { navigate } from '@/app/routes'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AccountPage } from './AccountPage'
import { DevicesPage } from './DevicesPage'
import { SecurityPage } from './SecurityPage'

type SettingsTab = 'account' | 'security' | 'devices'

/** 按独立路由展示账号资料、安全设置和登录设备。 */
export function SettingsLayout({ tab, user }: { tab: SettingsTab; user: AuthUser }) {
    return (
        <section className="mx-auto max-w-3xl space-y-6">
            <Tabs value={tab} onValueChange={(value) => {
                if (value === 'account' || value === 'security' || value === 'devices') {
                    navigate({ page: 'settings', tab: value })
                }
            }}>
                <TabsList className="h-auto w-full justify-start gap-1 p-1 sm:w-fit">
                    <TabsTrigger value="account" className="px-3 py-2">
                        <UserRound aria-hidden="true" />个人资料
                    </TabsTrigger>
                    <TabsTrigger value="security" className="px-3 py-2">
                        <ShieldCheck aria-hidden="true" />账号安全
                    </TabsTrigger>
                    <TabsTrigger value="devices" className="px-3 py-2">
                        <MonitorSmartphone aria-hidden="true" />登录设备
                    </TabsTrigger>
                </TabsList>
                <TabsContent value="account" className="pt-4"><AccountPage user={user} /></TabsContent>
                <TabsContent value="security" className="pt-4"><SecurityPage /></TabsContent>
                <TabsContent value="devices" className="pt-4"><DevicesPage /></TabsContent>
            </Tabs>
        </section>
    )
}
