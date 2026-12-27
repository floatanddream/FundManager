import type { ReactNode } from 'react'
import { Landmark } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

/** 登录与注册共用品牌和表单容器。 */
export function AuthLayout({ title, description, children }: { title: string; description: string; children: ReactNode }) {
    return (
        <main className="flex min-h-dvh flex-col items-center justify-center gap-7 px-4 py-10">
            <div className="flex items-center gap-3">
                <div className="brand-mark"><Landmark aria-hidden="true" /></div>
                <div className="flex flex-col">
                    <strong className="text-lg">FundManager</strong>
                    <span className="text-sm text-muted-foreground">基金账本</span>
                </div>
            </div>
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle className="text-xl">{title}</CardTitle>
                    <p className="text-sm text-muted-foreground">{description}</p>
                </CardHeader>
                <CardContent>{children}</CardContent>
            </Card>
        </main>
    )
}
