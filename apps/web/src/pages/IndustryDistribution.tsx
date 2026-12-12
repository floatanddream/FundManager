import { useEffect, useMemo, useRef, useState } from 'react'
import { init, use as echartsUse } from 'echarts/core'
import { PieChart } from 'echarts/charts'
import { TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { AssetIndustriesResponse, IndustryView } from '@fundmanager/contracts'
import type { EChartsCoreOption } from 'echarts/core'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
    Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/EmptyState'
import { formatDate, formatMoney, percentage } from '@/lib/format'
import { useAssetIndustries, useAllocation } from '@/queries/ledger'
import type { LedgerSession } from '@/stores/session'

echartsUse([PieChart, TooltipComponent, CanvasRenderer])

const colors = ['#5795e8', '#2d9f86', '#e1a64a', '#9b78dc', '#db7182', '#56a8b6', '#7b8da9']

interface ChartSlice {
    name: string;    //图例名称(必填)

    value: number;    //折算金额，单位元(必填)

    color: string;    //环形图颜色(必填)
}

/** 将各基金最新披露的行业权重按当前市值加权展示。 */
export function IndustryDistribution({ session }: { session: LedgerSession }) {
    const [tab, setTab] = useState('持仓穿透')
    const [period, setPeriod] = useState<'full' | 'latest'>('full')
    return (
        <Card className="panel-card">
            <div className="period-options mx-4 self-start" role="group" aria-label="组合分析">
                {['持仓穿透', '行业分布', '资产配置'].map((name) => (
                    <Button key={name} size="sm" variant="ghost" aria-pressed={tab === name} onClick={() => setTab(name)}>
                        {name}
                    </Button>
                ))}
            </div>
            {tab === '持仓穿透' && (
                <div className="mx-4 flex flex-wrap gap-1" role="group" aria-label="持仓报告范围">
                    <Button size="sm" variant={period === 'full' ? 'secondary' : 'ghost'}
                        aria-pressed={period === 'full'} onClick={() => setPeriod('full')}>最近完整持仓</Button>
                    <Button size="sm" variant={period === 'latest' ? 'secondary' : 'ghost'}
                        aria-pressed={period === 'latest'} onClick={() => setPeriod('latest')}>最新季度</Button>
                </div>
            )}
            {tab === '资产配置' ? <Allocation session={session} /> : (
                <IndustryChart session={session} view={tab === '持仓穿透' ? period : 'official'} />
            )}
        </Card>
    )
}

function IndustryChart({ session, view }: { session: LedgerSession; view: IndustryView }) {
    const { data, error, isPending } = useAssetIndustries(session, view)
    const title = view === 'official' ? '基金披露行业' : '申万二级行业'
    const [open, setOpen] = useState(false)
    const slices = useMemo(() => makeChartSlices(data), [data])
    const chartRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const element = chartRef.current
        if (!element || slices.length === 0) return
        const chart = init(element)
        chart.setOption({
            animation: false,
            tooltip: {
                trigger: 'item',
                renderMode: 'richText',
                formatter: (item: { name: string; value: number; percent: number }) =>
                    `${item.name}\n${formatMoney(item.value)} · ${percentage.format(item.percent)}%`,
            },
            series: [{
                type: 'pie',
                radius: ['66%', '88%'],
                center: ['50%', '50%'],
                avoidLabelOverlap: true,
                itemStyle: { borderColor: getComputedStyle(element.closest('.panel-card') ?? element).backgroundColor, borderWidth: 2 },
                label: { show: false },
                data: slices.map((slice) => ({
                    name: slice.name,
                    value: slice.value,
                    itemStyle: { color: slice.color },
                })),
            }],
        } satisfies EChartsCoreOption)
        const resize = new ResizeObserver(() => chart.resize())
        resize.observe(element)
        return () => {
            resize.disconnect()
            chart.dispose()
        }
    }, [slices])

    return (
        <>
            <CardHeader className="panel-header compact-header">
                <div>
                    <CardTitle>{title}</CardTitle>
                    <p>{reportDateLabel(data)}</p>
                </div>
                {data && data.funds.length > 0 && (
                    <Dialog open={open} onOpenChange={setOpen}>
                        <DialogTrigger render={<Button variant="ghost" size="sm" />}>查看全部</DialogTrigger>
                        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
                            <DialogHeader>
                                <DialogTitle>{title}明细</DialogTitle>
                                <DialogDescription>
                                    按当前市值和所选报告期权重折算，占比以组合总市值为分母。
                                </DialogDescription>
                            </DialogHeader>
                            <IndustryDetails data={data} />
                        </DialogContent>
                    </Dialog>
                )}
            </CardHeader>
            <CardContent>
                {isPending ? (
                    <div className="loading-state"><span className="spinner" />正在读取行业分布…</div>
                ) : error && !data ? (
                    <div className="notice notice-error" role="alert">行业分布读取失败：{error.message}</div>
                ) : !data || data.totalValue <= 0 || data.funds.length === 0 ? (
                    <EmptyState title="暂无持仓行业分布" description="记录已确认申购并取得净值后，行业分布会显示在这里。" />
                ) : !data.industries.length ? (
                    <EmptyState title={view === 'full' ? '暂无可核对的完整持仓' : '暂无可用行业数据'}
                        description={view === 'full' ? '可切换至最新季度查看已披露的持股。' : '等待采集报告或更新行业分类。'} />
                ) : (
                    <>
                        {error && <div className="notice notice-error" role="alert">刷新行业分布失败，当前显示已有数据：{error.message}</div>}
                        {view !== 'official' && <p className="mb-3 text-xs text-muted-foreground">
                            {view === 'full' ? '按最近可核对的半年报或年报计算。' : '只统计最新季度披露的股票，可能仅含前十大重仓股。'}
                            未匹配股票与非股票资产计入未知及其他。
                        </p>}
                        <div className="industry-visual">
                            <div className="industry-chart-wrap">
                                <div ref={chartRef} className="industry-chart" role="img" aria-label="组合行业分布环形图" />
                                <div className="industry-chart-center">
                                    <strong>{percentage.format(data.coverage)}%</strong>
                                    <span>行业覆盖率</span>
                                </div>
                            </div>
                            <div className="industry-legend">
                                {slices.map((slice) => (
                                    <div className="industry-legend-item" key={slice.name}>
                                        <span className="industry-legend-dot" style={{ backgroundColor: slice.color }} />
                                        <span className="industry-legend-name" title={slice.name}>{slice.name}</span>
                                        <strong>{percentage.format(data.totalValue > 0 ? slice.value / data.totalValue * 100 : 0)}%</strong>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="industry-summary">
                            <span>已覆盖 {formatMoney(data.totalValue - data.unknownValue)}</span>
                            <span>未知及其他 {formatMoney(data.unknownValue)} · {percentage.format(data.unknownWeight)}%</span>
                        </div>
                        {data.funds.some((fund) => fund.reportDate === null) && (
                            <p className="industry-notice">部分基金尚无可用行业披露，已计入未知及其他资产。</p>
                        )}
                    </>
                )}
            </CardContent>
        </>
    )
}

function makeChartSlices(data?: AssetIndustriesResponse): ChartSlice[] {
    if (!data) return []
    const top = data.industries.slice(0, 5).map((industry, index) => ({
        name: industry.name,
        value: industry.value,
        color: colors[index % colors.length],
    }))
    const restValue = data.industries.slice(5).reduce((total, industry) => total + industry.value, 0)
    if (restValue > 0) top.push({ name: '其他已披露行业', value: restValue, color: colors[5] })
    if (data.unknownValue > 0) top.push({ name: '未知及其他资产', value: data.unknownValue, color: '#718096' })
    return top.filter((slice) => slice.value > 0)
}

function reportDateLabel(data?: AssetIndustriesResponse) {
    if (!data || data.funds.length === 0) return '按持有基金披露的行业权重汇总'
    const dates = [...new Set(data.funds.flatMap((fund) => fund.reportDate ? [fund.reportDate] : []))]
    if (dates.length === 0) return '暂无可用的行业披露报告'
    if (dates.length === 1 && data.funds.every((fund) => fund.reportDate)) {
        return `报告截至 ${formatDate(dates[0])}`
    }
    return `各基金独立选取报告期 · ${dates.length} 个报告日期`
}

function IndustryDetails({ data }: { data: AssetIndustriesResponse }) {
    return (
        <div className="industry-details">
            <div className="industry-detail-summary">
                <span>组合市值 <strong>{formatMoney(data.totalValue)}</strong></span>
                <span>行业覆盖率 <strong>{percentage.format(data.coverage)}%</strong></span>
                <span>未知及其他 <strong>{formatMoney(data.unknownValue)} · {percentage.format(data.unknownWeight)}%</strong></span>
            </div>
            {data.industries.length === 0 ? (
                <EmptyState title="暂无已披露行业" description="当前持仓的基金尚无可用行业配置数据。" />
            ) : (
                <div className="industry-detail-list">
                    {data.industries.map((industry) => (
                        <section className="industry-detail-row" key={industry.name}>
                            <div className="industry-detail-heading">
                                <strong>{industry.name}</strong>
                                <span>{formatMoney(industry.value)} · {percentage.format(industry.weight)}%</span>
                            </div>
                            <div className="industry-fund-list">
                                {industry.funds.map((fund) => (
                                    <div className="industry-fund-row" key={`${industry.name}-${fund.fundCode}`}>
                                        <span>{fund.fundName} · {fund.fundCode}
                                            {fund.stocks && <small className="block text-muted-foreground">{fund.stocks.join('、')}</small>}
                                        </span>
                                        <span>{formatMoney(fund.value)} · 报告截至 {formatDate(fund.reportDate)}</span>
                                    </div>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            )}
            {data.unknownValue > 0 && (
                <div className="industry-unknown-detail">
                    <strong>未知及其他资产 · {formatMoney(data.unknownValue)} · {percentage.format(data.unknownWeight)}%</strong>
                    <p>包括暂无行业报告或未纳入已披露行业的部分，暂不能进一步分类。</p>
                </div>
            )}
            {data.funds.some((fund) => fund.reportDate === null) && (
                <section className="industry-detail-row">
                    <strong>暂无行业报告的基金</strong>
                    <div className="industry-fund-list">
                        {data.funds.filter((fund) => fund.reportDate === null).map((fund) => (
                            <div className="industry-fund-row" key={fund.fundCode}>
                                <span>{fund.fundName} · {fund.fundCode}</span>
                                <span>已计入未知及其他资产</span>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    )
}

function Allocation({ session }: { session: LedgerSession }) {
    const { data, error } = useAllocation(session)
    return (
        <CardContent className="grid gap-4">
            {error && <p role="alert">{error.message}</p>}
            {!data && !error && <div className="loading-state">正在读取资产配置…</div>}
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
                    <details>
                        <summary className="cursor-pointer text-sm">各基金报告期</summary>
                        {data.funds.map((fund) => (
                            <p key={fund.fundCode} className="mt-2 text-xs text-muted-foreground">
                                {fund.fundName} · {fund.fundCode} · {fund.reportDate ? formatDate(fund.reportDate) : '暂无报告'}
                            </p>
                        ))}
                    </details>
                </>
            )}
        </CardContent>
    )
}
