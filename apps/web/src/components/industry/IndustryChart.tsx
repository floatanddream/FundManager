import { useEffect, useMemo, useRef } from 'react'
import { init, use as echartsUse } from 'echarts/core'
import { PieChart } from 'echarts/charts'
import { TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { EChartsCoreOption } from 'echarts/core'
import type { AssetIndustriesResponse, IndustryView } from '@fundmanager/contracts'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Spinner } from '@/components/ui/spinner'
import { CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/EmptyState'
import { IndustryDetailsDialog } from './IndustryDetailsDialog'
import { formatDate, formatMoney, percentage } from '@/lib/format'
import { useAssetIndustries } from '@/queries/ledger'
import type { LedgerSession } from '@/stores/session'

echartsUse([PieChart, TooltipComponent, CanvasRenderer])

const colors = ['#5795e8', '#2d9f86', '#e1a64a', '#9b78dc', '#db7182', '#56a8b6', '#7b8da9']

interface ChartSlice {
    name: string;    //图例名称(必填)

    value: number;    //折算金额，单位元(必填)

    color: string;    //环形图颜色(必填)
}

/**
 * 按所选报告范围展示组合申万行业或官方行业，并提供明细入口。
 *
 * @param props 当前账本会话和报告范围
 * @returns 行业卡片的标题和内容
 */
export function IndustryChart({ session, view }: { session: LedgerSession; view: IndustryView }) {
    const { data, error, isPending, refetch } = useAssetIndustries(session, view)
    const title = view === 'official' ? '基金披露行业' : '申万二级行业'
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
                    <IndustryDetailsDialog key={view} data={data} title={title} view={view} colors={colors.slice(0, 5)} />
                )}
            </CardHeader>
            <CardContent>
                {error && <ErrorNotice
                    message={data ? '行业分布更新失败，当前显示上次查询结果。' : '行业分布读取失败：' + error.message}
                    onRetry={() => void refetch()} />}
                {isPending ? (
                    <div className="loading-state"><Spinner />正在读取行业分布…</div>
                ) : !data ? null : data.totalValue <= 0 || data.funds.length === 0 ? (
                    <EmptyState title="暂无持仓行业分布" description="记录已确认申购并取得净值后，行业分布会显示在这里。" />
                ) : !data.industries.length && data.funds.some(fund => fund.reportDate) ? (
                    <EmptyState title="暂无可用行业分类" description="所选报告中暂无可归入行业的持仓。" />
                ) : !data.industries.length ? (
                    <EmptyState title={view === 'full' ? '暂无可核对的完整持仓' : '暂无可用行业数据'}
                        description={view === 'full' ? '可切换至最新季度查看已披露的持股。' : '等待采集报告或更新行业分类。'} />
                ) : (
                    <>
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
                                        <strong>{percentage.format(slice.value / data.totalValue * 100)}%</strong>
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
    if (dates.length === 1) {
        return `报告截至 ${formatDate(dates[0])}`
    }
    return `各基金独立选取报告期 · ${dates.length} 个报告日期`
}
