import { useState } from 'react'
import type { AlertCondition, AlertFrequency, AlertFundSummary, AlertRuleResponse, CreateAlertRuleRequest } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { conditionDisabledReason, conditionLabels, frequencyLabels, parseAlertThreshold, previewAlertNav } from '@/lib/alert-form'

const groups: { label: string; conditions: AlertCondition[] }[] = [
    { label: '指定净值', conditions: ['navBelow', 'navAbove'] },
    { label: '涨跌幅', conditions: ['dailyDrop', 'dailyRise', 'relativeDrop', 'relativeRise'] },
    { label: '持仓亏损', conditions: ['holdingLoss'] },
]
const frequencies = Object.keys(frequencyLabels) as AlertFrequency[]

/** 编辑时固定基金和条件，保存失败保留输入供用户修改。 */
export function AlertRuleDialog({ summary, rule, pending, onClose, onSave }: {
    summary: AlertFundSummary
    rule?: AlertRuleResponse
    pending: boolean
    onClose: () => void
    onSave: (input: CreateAlertRuleRequest) => Promise<void>
}) {
    const [condition, setCondition] = useState<AlertCondition>(() => rule?.condition
        ?? (summary.intradaySupported ? 'navBelow' : 'holdingLoss'))
    const group = groups.find((item) => item.conditions.includes(condition))!
    const [threshold, setThreshold] = useState(rule ? String(rule.threshold) : '')
    const [frequency, setFrequency] = useState<AlertFrequency>(rule?.frequency ?? 'once')
    const [error, setError] = useState('')
    const navCondition = condition === 'navBelow' || condition === 'navAbove'
    const disabledReason = rule ? null : conditionDisabledReason(condition, summary)
    const value = parseAlertThreshold(threshold, condition)
    const preview = value === null ? null : previewAlertNav(condition, value, summary, rule?.baseline)
    const relative = condition === 'relativeDrop' || condition === 'relativeRise'
    const baseline = relative
        ? rule?.baseline?.nav ?? (summary.estimateStatus === 'available' ? summary.estimate?.nav : undefined)
        : condition === 'dailyDrop' || condition === 'dailyRise' ? summary.previousNav?.nav : undefined
    const baselineLabel = relative ? rule ? '锁定估值' : '保存时锁定当前估值' : '上一确认净值'

    function choose(next: AlertCondition) {
        if (rule || next === condition) return
        setCondition(next)
        setThreshold('')
        setError('')
    }

    async function save() {
        if (value === null || disabledReason) return
        setError('')
        try {
            await onSave({ fundCode: summary.fundCode, condition, threshold: value, frequency })
            onClose()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '保存预警失败，请重试')
        }
    }

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose() }}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{rule ? '编辑预警' : '添加预警'}</DialogTitle>
                    <DialogDescription>{summary.fundName} · {summary.fundCode}</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4">
                    <Tabs className="min-w-0 gap-3" value={group.label} onValueChange={(label) => {
                        const next = groups.find((item) => item.label === label)
                        if (next) choose(next.conditions[0])
                    }}>
                        <TabsList className="w-full" aria-label="预警方式">
                            {groups.map((item) => (
                                <TabsTrigger key={item.label} value={item.label}
                                    disabled={item !== group && Boolean(rule || conditionDisabledReason(item.conditions[0], summary))}>
                                    {item.label}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                        <TabsContent value={group.label} className="grid gap-1.5">
                            {condition !== 'holdingLoss' && (
                                <>
                                    <Label>预警条件</Label>
                                    <Select value={condition} disabled={Boolean(rule)} items={conditionLabels}
                                        onValueChange={(next) => { if (next) choose(next as AlertCondition) }}>
                                        <SelectTrigger className="w-full" aria-label="预警条件"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {group.conditions.map((item) => {
                                                const reason = rule ? null : conditionDisabledReason(item, summary)
                                                return (
                                                    <SelectItem key={item} value={item} disabled={Boolean(reason)}>
                                                        {conditionLabels[item]}{reason ? ' · ' + reason : ''}
                                                    </SelectItem>
                                                )
                                            })}
                                        </SelectContent>
                                    </Select>
                                </>
                            )}
                            {!rule && !summary.position && (
                                <p className="text-xs text-muted-foreground">持有基金后可设置持仓亏损预警</p>
                            )}
                        </TabsContent>
                    </Tabs>
                    {navCondition && summary.estimateStatus === 'available' && summary.estimate &&
                        <p className="text-sm text-muted-foreground">当前估值 {summary.estimate.nav.toFixed(4)}</p>}
                    {!navCondition && condition !== 'holdingLoss' && baseline !== undefined &&
                        <p className="text-sm text-muted-foreground">{baselineLabel} {baseline.toFixed(4)}</p>}
                    {condition === 'holdingLoss' && summary.position && (
                        <p className="text-sm text-muted-foreground">
                            持仓成本 {summary.position.cost.toFixed(2)} 元
                        </p>
                    )}
                    {disabledReason && <p className="text-sm text-muted-foreground">{disabledReason}</p>}
                    <div className="grid gap-1.5">
                        <Label htmlFor="alert-threshold">
                            {navCondition ? '触发净值（元）' : condition === 'holdingLoss' ? '亏损幅度（%）' : '触发幅度（%）'}
                        </Label>
                        <Input id="alert-threshold" type="number" inputMode="decimal" min="0" step="any"
                            value={threshold} onChange={(event) => setThreshold(event.target.value)}
                            placeholder={navCondition ? '例如 1.6000' : '例如 3'} />
                        {threshold && value === null && (
                            <p className="text-xs text-destructive">
                                {navCondition ? '请输入正数，最多 8 位小数。'
                                    : condition === 'dailyRise' || condition === 'relativeRise' ? '请输入正数，最多 4 位小数。'
                                        : '请输入大于 0 且不超过 100 的幅度，最多 4 位小数。'}
                            </p>
                        )}
                    </div>
                    {preview !== null && <p className="text-sm text-muted-foreground">
                        预计触发净值 {preview.toFixed(4)}
                    </p>}
                    <div className="grid gap-1.5">
                        <Label>提醒频率</Label>
                        <Select value={frequency} items={frequencyLabels}
                            onValueChange={(next) => { if (next) setFrequency(next as AlertFrequency) }}>
                            <SelectTrigger className="w-full" aria-label="提醒频率"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {frequencies.map((item) => (
                                    <SelectItem key={item} value={item}>{frequencyLabels[item]}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {frequency === 'eachCrossing' &&
                            <p className="text-xs text-muted-foreground">恢复后再次触线，间隔至少 30 分钟才会提醒。</p>}
                    </div>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={pending} onClick={onClose}>取消</Button>
                    <Button disabled={pending || value === null || Boolean(disabledReason)} onClick={() => void save()}>
                        {pending ? '正在保存…' : '保存预警'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
