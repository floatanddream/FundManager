import { useState } from 'react'
import { IndustryChart } from '@/components/industry/IndustryChart'
import { useAllocation } from '@/queries/ledger'
import { Alert } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/EmptyState'
import { formatDate, formatMoney, percentage } from '@/lib/format'
import type { LedgerSession } from '@/stores/session'

/** 将各基金最新披露的行业权重按当前市值加权展示。 */
export function IndustryDistribution({ session }: { session: LedgerSession }) {
    const [period, setPeriod] = useState<'full' | 'latest'>('full')
    return (
        <Card className="panel-card industry-panel">
            <Tabs defaultValue="持仓穿透" className="gap-4">
                <CardContent>
                    <TabsList className="segmented-tabs" aria-label="组合分析">
                        {['持仓穿透', '行业分布', '资产配置'].map((name) => (
                            <TabsTrigger key={name} value={name} className="text-xs">{name}</TabsTrigger>
                        ))}
                    </TabsList>
                </CardContent>
                <TabsContent value="持仓穿透" className="space-y-4">
                    <CardContent>
                        <ToggleGroup className="segmented-tabs" value={[period]} size="sm" aria-label="持仓报告范围"
                            onValueChange={([next]) => {
                                if (next === 'full' || next === 'latest') setPeriod(next)
                            }}>
                            <ToggleGroupItem value="full">最近完整持仓</ToggleGroupItem>
                            <ToggleGroupItem value="latest">最新季度</ToggleGroupItem>
                        </ToggleGroup>
                    </CardContent>
                    <IndustryChart session={session} view={period} />
                </TabsContent>
                <TabsContent value="行业分布" className="space-y-4"><IndustryChart session={session} view="official" /></TabsContent>
                <TabsContent value="资产配置"><Allocation session={session} /></TabsContent>
            </Tabs>
        </Card>
    )
}

function Allocation({ session }: { session: LedgerSession }) {
    const { data, error } = useAllocation(session)
    return (
        <CardContent className="grid gap-4">
            {error && <Alert variant="destructive" className="form-error">{error.message}</Alert>}
            {!data && !error && <div className="loading-state"><Spinner />正在读取资产配置…</div>}
            {data && !data.totalValue && <EmptyState title="暂无持仓" description="持有基金后可查看资产配置。" />}
            {data && data.totalValue > 0 && (
                <>
                    <CardTitle>资产配置 · {formatMoney(data.totalValue)}</CardTitle>
                    {data.items.map((item) => (
                        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-3 text-sm" key={item.name}>
                            <span>{item.name}</span>
                            <span>{formatMoney(item.value)}</span>
                            <strong className="min-w-16 text-right">{percentage.format(item.weight)}%</strong>
                        </div>
                    ))}
                    <p className="text-xs text-muted-foreground">按净值比例折算。其他资产及负债净额为倒算差额，可能为负。</p>
                    <Collapsible>
                        <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
                            各基金报告期
                            <ChevronDown aria-hidden="true" className="in-aria-expanded:rotate-180" />
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                            {data.funds.map((fund) => (
                                <p key={fund.fundCode} className="mt-2 text-xs text-muted-foreground">
                                    {fund.fundName} · {fund.fundCode} · {fund.reportDate ? formatDate(fund.reportDate) : '暂无报告'}
                                </p>
                            ))}
                        </CollapsibleContent>
                    </Collapsible>
                </>
            )}
        </CardContent>
    )
}
