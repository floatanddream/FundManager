import { useEffect, useRef, useState } from 'react'
import { init, use as echartsUse, type EChartsCoreOption } from 'echarts/core'
import { LineChart, ScatterChart } from 'echarts/charts'
import {
    AxisPointerComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent,
    type TooltipComponentOption,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type {
    FundEventsResponse, FundNavPoint, FundPerformanceQuery, IntradayHistoryPoint, ProfitTrendPoint, TradeMarker,
    TrendInterval
} from '@fundmanager/contracts'
import { formatDate, formatMoney, formatProfit, formatQuantity, unitPrice } from '@/lib/format'
import { buildFundEventMarkers } from './FundEventMarkers'
import { buildTradeEventMarkers, tradeSymbol, tradeDetails } from './TradeEventMarkers'

echartsUse([
    LineChart, ScatterChart, GridComponent, TooltipComponent, AxisPointerComponent, MarkLineComponent,
    VisualMapComponent, CanvasRenderer,
])

const clock = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

type Point = FundNavPoint | IntradayHistoryPoint | ProfitTrendPoint
type Metric = 'money' | 'nav' | 'cumulativeNav' | 'changePercent'

/** 使用各视图的实际日期与量纲绘图，只有已确认个人收益点关联账本明细。 */
export default function ProfitTrendChart({ points, interval, metric, onSelectDate, events, eventRange, trades }: {
    points: Point[]

    interval: TrendInterval

    metric: Metric

    onSelectDate?: (date: string) => void

    events?: FundEventsResponse

    eventRange?: FundPerformanceQuery

    trades?: TradeMarker[]
}) {
    const chartRef = useRef<HTMLDivElement>(null)
    const [darkScheme, setDarkScheme] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
    useEffect(() => {
        const media = window.matchMedia('(prefers-color-scheme: dark)')
        const updateScheme = (event: MediaQueryListEvent) => setDarkScheme(event.matches)
        media.addEventListener('change', updateScheme)
        return () => media.removeEventListener('change', updateScheme)
    }, [])

    useEffect(() => {
        const element = chartRef.current
        if (!element) return
        const chart = init(element)
        const daily = points.every((point) => 'estimatedAt' in point && point.estimatedAt && point.dailyProfit !== null)
        const values = points.map((point) => {
            if ('totalProfit' in point) return daily ? point.dailyProfit : point.totalProfit
            if ('estimatedAt' in point) return point.changePercent
            return metric === 'cumulativeNav' ? point.cumulativeNav : point.nav
        })
        const eventMarkers = events && (metric === 'nav' || metric === 'cumulativeNav')
            ? buildFundEventMarkers(points.map((point, index) => ({
                date: 'date' in point ? point.date : '',
                value: values[index],
            })), events, interval, eventRange)
            : []
        const tradeMarkers = trades && (metric === 'nav' || metric === 'cumulativeNav')
            ? buildTradeEventMarkers(points.map((point, index) => ({
                date: 'date' in point ? point.date : '',
                value: values[index],
            })), trades, interval, eventRange)
            : []
        chart.setOption(buildChartOption(points, values, interval, darkScheme, metric, eventMarkers, tradeMarkers))
        const handleClick = (event: { offsetX: number; offsetY: number }) => {
            if (!onSelectDate || !chart.containPixel({ gridIndex: 0 }, [event.offsetX, event.offsetY])) return
            const index = Math.round(Number(chart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX)))
            const point = points[index]
            if (point && 'date' in point && !('estimatedAt' in point && point.estimatedAt)) onSelectDate(point.date)
        }
        chart.getZr().on('click', handleClick)
        const resize = new ResizeObserver(() => chart.resize())
        resize.observe(element)
        return () => {
            resize.disconnect()
            chart.getZr().off('click', handleClick)
            chart.dispose()
        }
    }, [points, interval, metric, onSelectDate, darkScheme, events, eventRange, trades])

    return (
        <div
            ref={chartRef}
            className="profit-trend-chart"
            role="img"
            aria-label={{ money: '个人盈亏走势', nav: '单位净值走势', cumulativeNav: '累计净值走势', changePercent: '盘中涨跌幅' }[metric]}
        />
    )
}

function buildChartOption(
    chartPoints: Point[], values: (number | null)[], trendInterval: TrendInterval, dark: boolean, metric: Metric,
    eventMarkers: ReturnType<typeof buildFundEventMarkers>,
    tradeMarkers: ReturnType<typeof buildTradeEventMarkers>
): EChartsCoreOption {
    const isPrice = metric === 'nav' || metric === 'cumulativeNav'
    const numbers = values.filter((value) => value !== null)
    const max = Math.max(...numbers)
    const min = Math.min(...numbers)
    const positive = max > 0
    const negative = min < 0
    const crossesZero = !isPrice && positive && negative
    const gain = '#df484a'
    const loss = '#15926d'
    const axisText = (value: number) => isPrice ? unitPrice.format(value)
        : metric === 'money' ? formatMoney(value) : `${formatProfit(value)}%`
    const colorScheme = dark
        ? { text: '#94a3b8', border: '#334155', tooltip: '#111827', tooltipText: '#e2e8f0' }
        : { text: '#52627a', border: '#dbe3ef', tooltip: '#ffffff', tooltipText: '#172033' }

    const color = isPrice ? '#438cdd' : positive ? gain : negative ? loss : colorScheme.text
    const markersByIndex = new Map(eventMarkers.map((marker) => [marker.value[0], marker]))
    const tradesByIndex = new Map(tradeMarkers.map((marker) => [marker.value[0], marker]))

    return {
        animation: false,
        grid: { left: 62, right: 24, top: 20, bottom: 38 },
        tooltip: {
            trigger: 'axis',
            triggerOn: 'mousemove|click|mousewheel',
            confine: true,
            extraCssText: 'max-width: min(320px, 72vw); white-space: normal; overflow-wrap: anywhere;',
            backgroundColor: colorScheme.tooltip,
            borderColor: colorScheme.border,
            textStyle: { color: colorScheme.tooltipText },
            axisPointer: { type: 'cross', label: { backgroundColor: colorScheme.text, color: colorScheme.tooltip } },
            formatter: (value) => {
                const params = Array.isArray(value) ? value[0] : value
                if (!params) return ''
                const index = params.seriesName === 'fund-events'
                    ? eventMarkers[params.dataIndex]?.value[0]
                    : params.seriesName === 'my-trades' ? tradeMarkers[params.dataIndex]?.value[0] : params.dataIndex
                const point = chartPoints[index]
                if (!point) return ''
                const marker = markersByIndex.get(index)
                const details = [...(marker?.details ?? [])]
                const tradeMarker = tradesByIndex.get(index)
                if (tradeMarker) details.push(...tradeDetails(tradeMarker))
                if (!details.length) return describePoint(point)
                const safeDetails = details.map((line) =>
                    line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'))
                return [describePoint(point), ...safeDetails].join('<br/>')
            },
        } as TooltipComponentOption,
        xAxis: {
            type: 'category',
            boundaryGap: false,
            data: chartPoints.map((point) => {
                if ('estimatedAt' in point && point.estimatedAt) return clock.format(new Date(point.estimatedAt))
                return 'date' in point ? formatTrendDate(point.date, trendInterval) : ''
            }),
            axisLabel: { color: colorScheme.text, hideOverlap: true },
            axisLine: { lineStyle: { color: colorScheme.border } },
            axisTick: { show: false },
        },
        yAxis: {
            type: 'value',
            scale: true,
            minInterval: isPrice ? undefined : 0.01,
            axisLabel: { color: colorScheme.text, formatter: axisText },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: colorScheme.border, opacity: 0.55 } },
        },
        // 使用有限区间，让 ECharts 在零点生成正确的分段渐变。
        visualMap: !crossesZero ? [] : {
            show: false,
            dimension: 1,
            pieces: [
                { gte: min, lt: 0, color: loss },
                { gte: 0, lte: max, color: gain },
            ],
        },
        series: [{
            type: 'line',
            data: values.map((value, index) => [index, value]),
            smooth: false,
            showSymbol: chartPoints.length <= 12,
            symbolSize: 8,
            lineStyle: { width: 3 },
            itemStyle: crossesZero ? undefined : { color },
            areaStyle: { opacity: 0.09 },
            markLine: !crossesZero ? undefined : {
                silent: true,
                symbol: 'none',
                label: { show: false },
                data: [{ yAxis: 0 }],
                lineStyle: { color: colorScheme.text, type: 'dashed', opacity: 0.65 },
            },
        }, ...(eventMarkers.length ? [{
            name: 'fund-events',
            type: 'scatter' as const,
            data: eventMarkers.map((marker) => ({
                value: marker.value,
                label: { show: true, formatter: marker.label, color: '#fff', fontWeight: 700, fontSize: 11 },
                symbolSize: marker.label.length > 1 ? 32 : 24,
            })),
            symbol: 'circle',
            symbolSize: 24,
            itemStyle: { color: '#a8540b', borderColor: colorScheme.tooltip, borderWidth: 1, opacity: 1 },
            emphasis: { scale: 1.25 },
            z: 4,
        }] : []), ...(tradeMarkers.length ? [{
            name: 'my-trades',
            type: 'scatter' as const,
            data: tradeMarkers.map((marker) => ({
                ...tradeSymbol(marker),
                symbolOffset: markersByIndex.has(marker.value[0]) ? [0, 28] : [0, 0],
            })),
            symbol: 'circle',
            itemStyle: { borderColor: colorScheme.tooltip, borderWidth: 1 },
            emphasis: { scale: 1.2 },
            z: 5,
        }] : [])],
    }
}

function formatTrendDate(date: string, interval: TrendInterval): string {
    if (interval === 'year') return date.slice(0, 4)
    if (interval === 'month') return date.slice(0, 7)
    return date
}

function describePoint(point: Point) {
    const title = 'estimatedAt' in point && point.estimatedAt
        ? `预估 · ${clock.format(new Date(point.estimatedAt))}`
        : 'date' in point ? formatDate(point.date) : ''
    const items = [title, `单位净值　${unitPrice.format(point.nav)}`]
    if ('cumulativeNav' in point) items.push(`累计净值　${point.cumulativeNav === null ? '--' : unitPrice.format(point.cumulativeNav)}`)
    if ('changePercent' in point) items.push(`涨跌幅　${point.changePercent === null ? '--' : formatProfit(point.changePercent) + '%'}`)
    if ('dailyProfit' in point) items.push(`当日收益　${point.dailyProfit === null ? '--' : formatProfit(point.dailyProfit)}`)
    if ('totalProfit' in point) {
        items.push(`累计盈亏　${formatProfit(point.totalProfit)}`, `持有份额　${formatQuantity(point.shares)}`, `市值　${formatMoney(point.value)}`)
    }
    return items.join('<br/>')
}
