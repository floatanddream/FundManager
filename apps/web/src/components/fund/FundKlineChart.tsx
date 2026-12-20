import { useEffect, useMemo, useRef, useState } from 'react'
import { init, use as echartsUse, type EChartsCoreOption } from 'echarts/core'
import { BarChart, CandlestickChart } from 'echarts/charts'
import { AxisPointerComponent, DataZoomComponent, GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { Card } from '@/components/ui/card'
import type { DailyBar, TrendInterval } from '@fundmanager/contracts'
import { formatDate, formatMoney, profitClass, unitPrice } from '@/lib/format'

echartsUse([BarChart, CandlestickChart, AxisPointerComponent, DataZoomComponent, GridComponent, TooltipComponent, CanvasRenderer])

type CandleValues = [number, number, number, number]

/** 展示不复权成交 K 线及成交量，悬停时同步显示 OHLC 与成交额。 */
export default function FundKlineChart({ bars, interval }: { bars: DailyBar[]; interval: TrendInterval }) {
    const chartRef = useRef<HTMLDivElement>(null)
    const [hover, setHover] = useState<{ index: number; left: boolean } | null>(null)
    const [darkScheme, setDarkScheme] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
    const indices = useMemo(() => new Map(bars.map((bar, index) => [bar.date, index])), [bars])

    useEffect(() => {
        const media = window.matchMedia('(prefers-color-scheme: dark)')
        const update = (event: MediaQueryListEvent) => setDarkScheme(event.matches)
        media.addEventListener('change', update)
        return () => media.removeEventListener('change', update)
    }, [])

    useEffect(() => {
        const element = chartRef.current
        if (!element) return
        setHover(null)
        const chart = init(element)
        chart.setOption(buildKlineOption(bars, interval, darkScheme))
        const handlePointer = (value: unknown) => {
            if (!value || typeof value !== 'object') return
            const event = value as { axesInfo?: Array<{ axisDim: string; value: string | number }> }
            const category = event.axesInfo?.find((axis) => axis.axisDim === 'x')?.value
            const index = typeof category === 'string' ? indices.get(category) : category
            if (index == null || !bars[index]) {
                setHover(null)
                return
            }
            const x = chart.convertToPixel({ xAxisIndex: 0 }, index)
            const left = x >= chart.getWidth() / 2
            setHover((last) => last?.index === index && last.left === left ? last : { index, left })
        }
        chart.on('updateAxisPointer', handlePointer)
        const resetPointer = () => setHover(null)
        chart.getZr().on('globalout', resetPointer)
        const resize = new ResizeObserver(() => chart.resize())
        resize.observe(element)
        return () => {
            resize.disconnect()
            chart.off('updateAxisPointer', handlePointer)
            chart.getZr().off('globalout', resetPointer)
            chart.dispose()
        }
    }, [bars, indices, interval, darkScheme])

    return (
        <div className="relative min-w-0">
            <div ref={chartRef} className="h-[360px] w-full sm:h-[430px]" role="img"
                aria-label={`${intervalLabel(interval)} ETF K 线与成交量`} />
            {hover && bars[hover.index] && (
                <QuotePanel bar={bars[hover.index]} previous={bars[hover.index - 1]?.close} interval={interval} left={hover.left} />
            )}
        </div>
    )
}

function QuotePanel({ bar, previous, interval, left }: {
    bar: DailyBar
    previous?: number
    interval: TrendInterval
    left: boolean
}) {
    // 查询区间的首根 K 线没有前收盘价，不能用本期开盘价代替。
    const base = previous && previous > 0 ? previous : null
    const change = base ? bar.close - base : null
    const sign = change != null && change > 0 ? '+' : ''
    const prices = [['开盘', bar.open], ['最高', bar.high], ['最低', bar.low], ['收盘', bar.close]] as const

    return (
        <Card className={`pointer-events-none absolute top-3 z-10 w-40 max-w-[49%] gap-1 bg-popover/95 p-2 text-xs
            text-popover-foreground shadow-md sm:w-48 sm:p-3 ${left ? 'left-0 sm:left-[68px]' : 'right-0 sm:right-5'}`}>
            <strong>{formatDate(bar.date)} · {intervalLabel(interval)}线</strong>
            <dl className="grid gap-0.5 tabular-nums sm:gap-1">
                {prices.map(([label, price]) => (
                    <Value key={label} label={label} value={unitPrice.format(price)} delta={base ? price - base : null} />
                ))}
                <Value label="涨跌额" value={change == null ? '--' : sign + unitPrice.format(change)} delta={change} />
                <Value label="涨跌幅" value={change == null || !base ? '--' : sign + (change / base * 100).toFixed(2) + '%'} delta={change} />
                <Value label="振幅" value={base ? ((bar.high - bar.low) / base * 100).toFixed(2) + '%' : '--'} />
                <Value label="成交量" value={formatLots(bar.volumeLots)} />
                <Value label="成交额" value={formatAmount(bar.amount)} />
            </dl>
        </Card>
    )
}

function Value({ label, value, delta }: { label: string; value: string; delta?: number | null }) {
    return <div className="flex justify-between gap-1">
        <dt className="shrink-0 text-muted-foreground">{label}</dt>
        <dd className={delta == null ? undefined : profitClass(delta)}>{value}</dd>
    </div>
}

function formatLots(value: number | null) {
    if (value === null) return '--'
    if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(2)} 亿手`
    if (value >= 10_000) return `${(value / 10_000).toFixed(2)} 万手`
    return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value)} 手`
}

function formatAmount(value: number | null) {
    if (value === null) return '--'
    if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(2)} 亿元`
    if (value >= 10_000) return `${(value / 10_000).toFixed(2)} 万元`
    return formatMoney(value)
}

function intervalLabel(interval: TrendInterval) {
    return { day: '日', week: '周', month: '月', year: '年' }[interval]
}

function buildKlineOption(bars: DailyBar[], interval: TrendInterval, dark: boolean): EChartsCoreOption {
    const text = dark ? '#94a3b8' : '#52627a'
    const border = dark ? '#334155' : '#dbe3ef'
    const background = dark ? '#111827' : '#ffffff'
    const labels = bars.map((bar) => bar.date)
    const spansYears = labels[0].slice(0, 4) !== labels.at(-1)?.slice(0, 4)
    const candles: CandleValues[] = bars.map((bar) => [bar.open, bar.close, bar.low, bar.high])
    const volume = bars.map((bar) => ({
        value: bar.volumeLots,
        itemStyle: { color: bar.close >= bar.open ? '#df484a' : '#15926d' },
    }))
    const axis = { axisLine: { lineStyle: { color: border } } }

    return {
        animation: false,
        axisPointer: { link: [{ xAxisIndex: 'all' }], label: { backgroundColor: text, color: background } },
        grid: [
            { left: 64, right: 18, top: 22, height: '60%' },
            { left: 64, right: 18, top: '72%', height: '13%' },
        ],
        tooltip: {
            trigger: 'axis',
            showContent: false,
            axisPointer: { type: 'cross' },
        },
        xAxis: [
            {
                type: 'category', data: labels, boundaryGap: true, axisLabel: { show: false },
                axisPointer: { label: { show: false } }, ...axis,
            },
            {
                type: 'category', data: labels, gridIndex: 1, boundaryGap: true, axisLabel: {
                    show: true, color: text, hideOverlap: true,
                    formatter: (value: string) => {
                        if (interval === 'year') return value.slice(0, 4)
                        if (interval === 'month') return value.slice(0, 7)
                        return spansYears ? value : value.slice(5)
                    },
                }, ...axis,
            },
        ],
        yAxis: [
            { scale: true, splitLine: { lineStyle: { color: border } }, axisLabel: { color: text } },
            {
                min: 0, gridIndex: 1, splitNumber: 2, splitLine: { show: false },
                axisLabel: { color: text, formatter: compactLots },
            },
        ],
        dataZoom: [
            {
                type: 'inside', xAxisIndex: [0, 1], zoomOnMouseWheel: true,
                moveOnMouseMove: true, moveOnMouseWheel: false, preventDefaultMouseMove: false,
            },
            { type: 'slider', xAxisIndex: [0, 1], bottom: 2, height: 20, borderColor: border, textStyle: { color: text } },
        ],
        series: [
            {
                name: 'K线', type: 'candlestick', data: candles,
                itemStyle: { color: '#df484a', color0: '#15926d', borderColor: '#df484a', borderColor0: '#15926d' },
                xAxisIndex: 0, yAxisIndex: 0,
            },
            { name: '成交量', type: 'bar', data: volume, xAxisIndex: 1, yAxisIndex: 1, barMaxWidth: 12 },
        ],
    }
}

function compactLots(value: number) {
    if (value >= 100_000_000) return (value / 100_000_000).toFixed(1) + '亿'
    if (value >= 10_000) return (value / 10_000).toFixed(0) + '万'
    return String(value)
}
