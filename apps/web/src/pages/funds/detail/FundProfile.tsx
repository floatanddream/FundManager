import { BadgeCheck, Building2, CalendarDays, ChevronDown, FileText, Users, Wallet } from 'lucide-react'
import type { FundDetailResponse } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { formatDate } from '@/lib/format'

/** 默认折叠展示档案字段，未采集时提供独立重试。 */
export function FundProfile({ data, onRetry }: { data: FundDetailResponse; onRetry: () => void }) {
    return <Collapsible>
        <Card className="gap-0 py-0">
            <CollapsibleTrigger render={<Button variant="ghost" className="h-auto justify-between rounded-xl p-4 sm:p-6" />}>
                <span className="flex items-center gap-2 font-semibold"><FileText aria-hidden />基金档案</span>
                <ChevronDown aria-hidden className="transition-transform in-aria-expanded:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent>
                <CardContent className="grid gap-4 border-t px-4 py-5 sm:grid-cols-2 sm:px-6">
                    <Field icon={FileText} label="基金全称" value={data.profile?.fullName} />
                    <Field icon={Building2} label="基金管理人" value={data.profile?.company} />
                    <Field icon={Users} label="基金经理" value={data.profile?.managers?.join('、')} />
                    <Field icon={CalendarDays} label="成立日期"
                        value={data.profile?.establishedOn && formatDate(data.profile.establishedOn)} />
                    <Field icon={Wallet} label="基金规模"
                        value={data.profile?.netAssetsYi == null
                            ? undefined : `${data.profile.netAssetsYi.toLocaleString('zh-CN')} 亿元`}
                        hint={data.profile?.reportDate ? `报告期 ${formatDate(data.profile.reportDate)}` : undefined} />
                    <Field icon={BadgeCheck} label="交易状态" value={data.status?.tradingStatus?.join(' / ')} />
                    <Field icon={FileText} label="业绩比较基准" value={data.profile?.benchmark}
                        className="sm:col-span-2" />
                    {!data.profile && <div className="flex items-center justify-between gap-2 sm:col-span-2">
                        <p className="text-xs text-muted-foreground">
                            {data.refreshing ? '基金档案正在更新，稍后会自动显示。' : '暂时没有基金档案。'}
                        </p>
                        {!data.refreshing && <Button variant="outline" size="sm" onClick={onRetry}>重试</Button>}
                    </div>}
                </CardContent>
            </CollapsibleContent>
        </Card>
    </Collapsible>
}

function Field({ icon: Icon, label, value, hint, className = '' }: {
    icon: typeof FileText
    label: string
    value?: string | null
    hint?: string
    className?: string
}) {
    return <div className={`min-w-0 ${className}`}>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Icon aria-hidden className="size-3.5" />{label}
        </span>
        <p className="mt-1 break-words text-sm">{value || '--'}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
}
