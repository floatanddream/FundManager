import { useState } from 'react'
import { PieChart as PieChartIcon } from 'lucide-react'
import type { AllocationSummary } from '@fundmanager/contracts'
import { EmptyState } from '@/components/EmptyState'
import { ReportDateSelect } from './ReportDateSelect'

const colors = ['#438cdd', '#9d78d2', '#d69a35', '#30a579', '#718096']
const categories = [
    ['stock', '股票'], ['bond', '债券'], ['cash', '现金'], ['depositaryReceipts', '存托凭证'], ['other', '其他资产及负债净额']
] as const

/** 按报告期展示资产配置，披露不完整时保留数值而不推算图形。
 *
 * @param rows 最近的基金资产配置
 * @returns 资产比例图表、明细和报告期选择
 */
export function AllocationPanel({ rows }: { rows: AllocationSummary[] }) {
    const [selectedDate, setSelectedDate] = useState('')
    const selected = rows.find((row) => row.reportDate === selectedDate) ?? rows[0]

    if (!selected) return <EmptyState title="暂无资产配置披露" description="基金公布持仓报告后会在这里显示。" />

    const entries = categories.map(([key, label], index) => ({
        key, label, value: selected[key], color: colors[index]
    })).filter((entry) => entry.key !== 'depositaryReceipts' || selected.depositaryReceipts != null)
    const missing = entries.some((entry) => entry.value == null)
    const negative = entries.some((entry) => (entry.value ?? 0) < 0)
    const sum = entries.reduce((total, entry) => total + (entry.value ?? 0), 0)
    const chartEntries = missing || negative ? [] : entries.filter((entry) => (entry.value ?? 0) > 0)
    const gradient = chartEntries.reduce<{ stops: string[]; start: number }>((result, entry) => {
        const end = result.start + entry.value! / sum * 100
        result.stops.push(`${entry.color} ${result.start}% ${end}%`)
        result.start = end
        return result
    }, { stops: [], start: 0 }).stops.join(', ')

    return <div className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">各项占基金净值比例</p>
            <ReportDateSelect label="资产配置报告期" rows={rows} value={selected.reportDate} onChange={setSelectedDate} />
        </div>
        {missing && <p className="text-xs text-muted-foreground">部分比例未披露，无法计算净额。</p>}
        {!missing && negative && <p className="text-xs text-muted-foreground">资产占比合计超过 100%，差额计入其他资产及负债净额。</p>}
        {chartEntries.length > 0
            ? <div className="grid items-center gap-6 sm:grid-cols-[minmax(9rem,0.7fr)_minmax(0,1fr)]">
                <div className="mx-auto grid size-40 place-items-center rounded-full"
                    style={{ background: `conic-gradient(${gradient})` }} role="img"
                    aria-label={entries.map(({ label, value }) => `${label} ${value}%`).join('，')}>
                    <div className="grid size-24 place-items-center rounded-full bg-card text-center">
                        <PieChartIcon className="size-5 text-muted-foreground" aria-hidden />
                        <span className="text-xs text-muted-foreground">占净值</span>
                    </div>
                </div>
                <AssetRows entries={entries} />
            </div>
            : <AssetRows entries={entries} />}
    </div>
}

function AssetRows({ entries }: { entries: Array<{ key: string; label: string; value: number | null | undefined; color: string }> }) {
    return <dl className="divide-y">
        {entries.map(({ key, label, value, color }) => <div key={key} className="flex items-center justify-between gap-3 py-3">
            <dt className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                {label}
            </dt>
            <dd className="font-medium tabular-nums">{value == null ? '未披露' : `${value.toFixed(2)}%`}</dd>
        </div>)}
    </dl>
}
