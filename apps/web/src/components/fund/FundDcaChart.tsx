import { useEffect, useRef } from 'react'
import { init, use as register } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { FundDcaPoint } from '@fundmanager/contracts'
import { formatMoney } from '@/lib/format'

register([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

/** 对比每个净值日的持仓市值和已投入本金，现金分红单独列示。 */
export default function FundDcaChart({ points }: { points: FundDcaPoint[] }) {
    const element = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (!element.current) return
        const chart = init(element.current)
        const color = getComputedStyle(element.current).color
        const line = { type: 'line', showSymbol: points.length === 1 }
        chart.setOption({
            animation: false,
            grid: { top: 36, left: 8, right: 16, bottom: 8, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
            legend: {
                top: 0, left: 'center', itemGap: 20, icon: 'roundRect', itemWidth: 14, itemHeight: 4,
                textStyle: { color }, selectedMode: false,
            },
            tooltip: { trigger: 'axis', confine: true, valueFormatter: (value: number) => formatMoney(value) },
            xAxis: {
                type: 'category', data: points.map(({ date }) => date),
                axisLabel: { color, hideOverlap: true }, boundaryGap: false,
            },
            yAxis: { type: 'value', axisLabel: { color }, splitLine: { lineStyle: { color, opacity: 0.2 } } },
            series: [
                { ...line, name: '累计投入', data: points.map(({ invested }) => invested), step: 'end', color: '#d69a35' },
                { ...line, name: '持仓市值', data: points.map(({ value }) => value), color: '#438cdd', areaStyle: { opacity: 0.08 } },
            ],
        })
        const observer = new ResizeObserver(() => chart.resize())
        observer.observe(element.current)
        return () => {
            observer.disconnect()
            chart.dispose()
        }
    }, [points])

    return <div ref={element} className="h-56 min-w-0 text-muted-foreground" role="img" aria-label="定投累计投入与持仓市值" />
}
