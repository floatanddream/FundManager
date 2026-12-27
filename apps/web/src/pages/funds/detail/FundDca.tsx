import type { LedgerCredential } from '@/stores/session'
import { lazy, Suspense, useState } from 'react'
import { Calculator } from 'lucide-react'
import type { DcaFrequency, FundDcaRequest, FundDcaResponse } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { beijingToday, formatDate, formatMoney, formatProfit, profitClass } from '@/lib/format'
import { useFundDca } from '@/queries/fund-dca'

const Chart = lazy(() => import('@/components/fund/FundDcaChart'))
const frequencies = { day: '每日', week: '每周', month: '每月' }
const modes = { reinvest: '红利再投', cash: '现金分红' }

/** 定投结果只存在于当前基金的弹窗，修改参数后需重新测算。 */
export function FundDca({ fundCode, credential }: { fundCode: string; credential: LedgerCredential }) {
    return <Dialog>
        <DialogTrigger render={<Button variant="outline" />}><Calculator aria-hidden />定投测算</DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
                <DialogTitle>历史定投测算</DialogTitle>
                <DialogDescription>按历史净值模拟投入，不会写入账本。</DialogDescription>
            </DialogHeader>
            <DcaForm fundCode={fundCode} credential={credential} />
        </DialogContent>
    </Dialog>
}

function DcaForm({ fundCode, credential }: { fundCode: string; credential: LedgerCredential }) {
    const today = beijingToday()
    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState(today)
    const [frequency, setFrequency] = useState<DcaFrequency>('month')
    const [amount, setAmount] = useState('1000')
    const [feeRate, setFeeRate] = useState('0')
    const [mode, setMode] = useState<FundDcaRequest['dividendMode']>('reinvest')
    const simulation = useFundDca(credential, fundCode)
    const input: FundDcaRequest = {
        startDate, endDate, frequency, amount: Number(amount), feeRate: Number(feeRate) / 100, dividendMode: mode,
    }
    const current = JSON.stringify(input) === JSON.stringify(simulation.variables)
    const valid = startDate && endDate && startDate <= endDate && input.amount > 0 && feeRate !== ''
    const schedule = frequency === 'day' ? '每个净值日投入一次' : frequency === 'week'
        ? '每周按起始日的星期定投，休市顺延' : '每月按起始日定投，短月取月末，休市顺延'

    return <form className="grid min-w-0 gap-4" onSubmit={(event) => {
        event.preventDefault()
        if (valid && !simulation.isPending) simulation.mutate(input)
    }}>
        <div className="grid grid-cols-2 gap-3 text-sm [&_button]:w-full">
            <div className="grid min-w-0 gap-1"><label htmlFor="dca-start">开始日期</label>
                <DatePicker id="dca-start" value={startDate} max={endDate || today} onChange={setStartDate} />
            </div>
            <div className="grid min-w-0 gap-1"><label htmlFor="dca-end">结束日期</label>
                <DatePicker id="dca-end" value={endDate} min={startDate} max={today} onChange={setEndDate} />
            </div>
            <label className="grid gap-1">每期金额（元）
                <Input type="number" required min="0.01" max="100000000" step="0.01" value={amount}
                    onChange={(event) => setAmount(event.target.value)} />
            </label>
            <label className="grid gap-1">申购费率（%）
                <Input type="number" required min="0" max="10" step="any" value={feeRate}
                    onChange={(event) => setFeeRate(event.target.value)} />
            </label>
            <div className="grid gap-1"><label htmlFor="dca-frequency">定投频率</label>
                <Select items={frequencies} value={frequency} onValueChange={(value) => { if (value) setFrequency(value) }}>
                    <SelectTrigger id="dca-frequency"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {Object.entries(frequencies).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
            <div className="grid gap-1"><label htmlFor="dca-mode">分红方式</label>
                <Select items={modes} value={mode} onValueChange={(value) => { if (value) setMode(value) }}>
                    <SelectTrigger id="dca-mode"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {Object.entries(modes).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
        </div>
        <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{schedule}</p>
            <Button type="submit" disabled={!valid || simulation.isPending}>{simulation.isPending ? '测算中…' : '开始测算'}</Button>
        </div>
        {current && simulation.error && <p role="alert" className="text-sm text-destructive">{simulation.error.message}</p>}
        {current && simulation.data && <Results result={simulation.data} />}
    </form>
}

function Results({ result }: { result: FundDcaResponse }) {
    const last = result.points.at(-1)
    return <section className="grid min-w-0 gap-3 border-t pt-3" aria-live="polite">
        {result.warnings.map((warning) => <p key={warning} className="text-sm text-muted-foreground">{warning}</p>)}
        {last && <>
            <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                <span>截至 {formatDate(last.date)} · 已投入 {result.actualContributions} 次</span>
                <span>已收分红 {formatMoney(result.dividends)} · 跳过 {result.skippedPeriods} 次</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Metric label="累计投入" value={formatMoney(result.invested)} />
                <Metric label="期末市值" value={formatMoney(result.value)} />
                <Metric label="累计收益" value={formatMoney(result.profit)} color={profitClass(result.profit)} />
                {result.receivable > 0 && <Metric label="应收分红" value={formatMoney(result.receivable)} />}
                <Metric label="投入收益率" value={formatProfit(result.returnPercent) + '%'} color={profitClass(result.returnPercent)} />
                <Metric label="年化收益率 (XIRR)" value={result.xirrPercent == null ? '--' : formatProfit(result.xirrPercent) + '%'} />
            </div>
            <Suspense fallback={<p>正在加载定投走势…</p>}><Chart points={result.points} /></Suspense>
        </>}
    </section>
}

function Metric({ label, value, color }: { label: string; value: string; color?: string }) {
    return <div className="grid gap-1 tabular-nums">
        <span className="text-xs text-muted-foreground">{label}</span><strong className={color}>{value}</strong>
    </div>
}
