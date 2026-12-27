import type { PositionResponse } from '@fundmanager/contracts'
import { useState } from 'react'
import { ArrowLeftRight, BellRing } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Empty, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { useAlertFund, useAlertRules } from '@/queries/alerts'
import type { LedgerSession } from '@/stores/session'
import { AlertFundSelector } from './AlertFundSelector'
import { AlertFundSummary } from './AlertFundSummary'
import { AlertRuleList } from './AlertRuleList'

interface AlertsPageProps {
    session: LedgerSession    //当前账本会话(必填)

    fundCode?: string    //从详情页或选择器进入时指定的基金(非必填)

    positions: PositionResponse[]    //当前持仓列表(必填)
}

/** 选基状态由地址栏管理，按基金重新挂载表单以隔离未提交的草稿。 */
export function AlertsPage({ session, fundCode, positions }: AlertsPageProps) {
    const [open, setOpen] = useState(false)
    const rules = useAlertRules(session)
    const selected = fundCode ?? positions[0]?.fundCode ?? rules.data?.[0]?.fundCode
    const selector = (
        <AlertFundSelector session={session} fundCode={selected} positions={positions}
            rules={rules.data} onSelect={() => setOpen(false)} />
    )
    return (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-5">
            <Card className="hidden min-w-0 gap-3 p-4 lg:flex">{selector}</Card>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger render={<Button variant="outline" className="w-full lg:hidden" />}>
                    <ArrowLeftRight aria-hidden />{selected ? '切换基金' : '选择基金'}
                </DialogTrigger>
                <DialogContent className="max-h-[85dvh] overflow-auto" aria-describedby={undefined}>
                    <DialogHeader><DialogTitle>选择预警基金</DialogTitle></DialogHeader>
                    {selector}
                </DialogContent>
            </Dialog>
            <div className="grid min-w-0 gap-4">
                {rules.error && <ErrorNotice message={rules.error.message} onRetry={() => void rules.refetch()} />}
                {selected ? <FundAlerts key={selected} session={session} code={selected} /> : (
                    <Empty>
                        <EmptyMedia variant="icon"><BellRing aria-hidden /></EmptyMedia>
                        <EmptyTitle>选择基金，查看或添加预警</EmptyTitle>
                    </Empty>
                )}
            </div>
        </div>
    )
}

// 读取失败时可重试，后台刷新出错不卸载正在编辑的弹窗。
function FundAlerts({ session, code }: { session: LedgerSession; code: string }) {
    const summary = useAlertFund(session, code)
    if (summary.isPending) return <Skeleton className="h-48 w-full" role="status" aria-label="正在加载基金预警" />
    return (
        <>
            {summary.error && <ErrorNotice message={summary.error.message} onRetry={() => void summary.refetch()} />}
            {summary.data && (
                <>
                    <AlertFundSummary session={session} summary={summary.data} />
                    <AlertRuleList session={session} summary={summary.data} />
                </>
            )}
        </>
    )
}
