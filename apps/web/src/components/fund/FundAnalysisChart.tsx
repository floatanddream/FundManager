import { useEffect, useRef } from 'react'
import { init, use as register, type EChartsCoreOption } from 'echarts/core'
import { LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, type TooltipComponentOption } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { FundComparisonResponse, FundDrawdownResponse, TradeMarker, TrendInterval } from '@fundmanager/contracts'
import { formatDate, formatProfit } from '@/lib/format'
import { buildTradeEventMarkers, tradeSymbol, tradeDetails } from './TradeEventMarkers'

register([LineChart, ScatterChart, GridComponent, TooltipComponent, CanvasRenderer])

interface Props {
    data: FundComparisonResponse | FundDrawdownResponse    //已按周期取点的非空数据(必填)

    indexName?: string    //参考指数简称，仅对比图使用(非必填)

    interval: TrendInterval    //自然周期(必填)

    trades?: TradeMarker[]    //当前账本已确认申赎(非必填)
}

/** 仅在数据或图表主题变化时重绘，离开详情页时释放画布。 */
export default function FundAnalysisChart({ data, interval, indexName, trades }: Props) {
    const element = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (!element.current) return
        const chart = init(element.current)
        const scheme = window.matchMedia('(prefers-color-scheme: dark)')
        const render = () => chart.setOption(options({ data, interval, indexName, trades }, scheme.matches), true)
        render()
        const observer = new ResizeObserver(() => chart.resize())
        observer.observe(element.current)
        scheme.addEventListener('change', render)
        return () => {
            observer.disconnect()
            scheme.removeEventListener('change', render)
            chart.dispose()
        }
    }, [data, interval, indexName, trades])

    return <div ref={element} role="img" className="h-72 w-full min-w-0 sm:h-80"
        aria-label={'summary' in data ? '基金回撤走势' : `基金与${indexName}累计收益对比`} />
}

function options({ data, interval, indexName, trades }: Props, dark: boolean): EChartsCoreOption {
    const text = dark ? '#94a3b8' : '#52627a'
    const border = dark ? '#334155' : '#dbe3ef'
    const dates = data.points.map(({ date }) => date)
    const lastDate = dates.at(-1)!
    const markers = 'indexCode' in data && trades?.length
        ? buildTradeEventMarkers(data.points.map(({ date, fundReturn }) => ({ date, value: fundReturn })),
            trades.filter(({ date }) => date > dates[0] && date <= lastDate), interval)
        : []
    const byIndex = new Map(markers.map((marker) => [marker.value[0], marker]))
    const tooltip: TooltipComponentOption = {
        trigger: 'axis', confine: true, renderMode: 'richText',
        backgroundColor: dark ? '#111827' : '#ffffff', borderColor: border,
        textStyle: { color: dark ? '#e2e8f0' : '#172033', fontSize: 12 },
        formatter: (params) => {
            const item = Array.isArray(params) ? params[0] : params
            if (!item) return ''
            const index = item.seriesName === 'my-trades' ? markers[item.dataIndex].value[0] : item.dataIndex
            const point = data.points[index]
            if (!point) return ''
            const lines = [formatDate(point.date)]
            if ('drawdown' in point) lines.push(`回撤　${formatProfit(point.drawdown)}%`)
            else lines.push(`本基金　${formatProfit(point.fundReturn)}%`, `${indexName}　${formatProfit(point.indexReturn)}%`,
                `超额收益　${formatProfit(point.excess)} 个百分点`)
            const marker = byIndex.get(index)
            if (marker) lines.push(...tradeDetails(marker))
            return lines.join('\n')
        },
    }
    const line = { type: 'line', showSymbol: dates.length <= 12, symbolSize: 6, lineStyle: { width: 2 } }
    const series = 'summary' in data
        ? [{ ...line, name: '回撤', color: '#15926d', areaStyle: { opacity: 0.16 }, data: data.points.map((p) => p.drawdown) }]
        : [
            { ...line, name: '本基金', color: '#438cdd', data: data.points.map((p) => p.fundReturn) },
            { ...line, name: indexName, color: '#d69a35', data: data.points.map((p) => p.indexReturn) },
            {
                type: 'scatter', name: 'my-trades', z: 5,
                data: markers.map(tradeSymbol),
            },
        ]
    return {
        animation: false, grid: { top: 24, bottom: 34, left: 56, right: 26 },
        tooltip, series,
        xAxis: {
            type: 'category', data: dates, boundaryGap: false,
            axisLine: { onZero: false, lineStyle: { color: border } }, axisTick: { show: false },
            axisLabel: { color: text, hideOverlap: true, formatter: (date: string) =>
                dates[0].slice(0, 4) === lastDate.slice(0, 4) ? date.slice(5) : date },
        },
        yAxis: {
            type: 'value', minInterval: 0.01, max: 'summary' in data ? 0 : undefined,
            axisLabel: { color: text, formatter: '{value}%' }, splitLine: { lineStyle: { color: border, opacity: 0.55 } },
        },
    }
}
