import { useEffect, useRef } from 'react'
import type { FundContribution } from '@fundmanager/contracts'
import { init, use as register } from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { formatProfit } from '@/lib/format'

register([BarChart, GridComponent, TooltipComponent, CanvasRenderer])

/** 正负金额使用相同刻度，右侧保留精确数值，长名称可通过悬停查看。 */
export function ContributionChart({ rows }: { rows: FundContribution[] }) {
    const element = useRef<HTMLDivElement>(null)
    useEffect(() => {
        const container = element.current
        if (!container) return
        const chart = init(container)
        const scheme = window.matchMedia('(prefers-color-scheme: dark)')
        const labels = rows.map(row => row.fundName + ' · ' + row.fundCode)
        const limit = rows.reduce((max, row) => Math.max(max, Math.abs(row.profit)), 0) || 1
        const axis = { type: 'category', inverse: true, axisTick: { show: false }, data: labels }

        function resize() {
            if (!container?.clientWidth) return
            const dark = scheme.matches
            const color = getComputedStyle(container).color
            const amounts = rows.map(({ profit }) => ({
                value: profit, itemStyle: { color: profit > 0 ? '#df484a' : profit < 0 ? '#15926d' : color },
            }))
            chart.resize({ width: container.clientWidth, height: rows.length * 42 })
            const width = Math.min(230, Math.round(container.clientWidth * 0.32))
            chart.setOption({
                animation: false,
                grid: { left: 0, right: 0, top: 0, bottom: 0, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
                tooltip: {
                    trigger: 'axis', confine: true, renderMode: 'richText',
                    backgroundColor: dark ? '#111827' : '#ffffff',
                    borderColor: dark ? '#334155' : '#dbe3ef',
                    borderRadius: 8,
                    textStyle: { color: dark ? '#e2e8f0' : '#172033', fontSize: 12 },
                    axisPointer: {
                        type: 'shadow',
                        shadowStyle: { color: dark ? 'rgba(148,163,184,0.08)' : 'rgba(51,65,85,0.05)' },
                    },
                    valueFormatter: (value: number) => formatProfit(value) + ' 元',
                },
                xAxis: { type: 'value', show: false, min: -limit, max: limit },
                yAxis: [
                    {
                        ...axis, axisLine: { show: true, onZero: true, lineStyle: { color, opacity: 0.5 } },
                        axisLabel: { interval: 0, color, width, overflow: 'truncate' },
                    },
                    {
                        ...axis, position: 'right', axisLine: { show: false },
                        axisLabel: {
                            interval: 0, color, formatter: (_: string, index: number) => formatProfit(rows[index].profit),
                        },
                    },
                ],
                series: [{ type: 'bar', name: '盈亏贡献', barWidth: 14, data: amounts }],
            })
        }
        const observer = new ResizeObserver(resize)
        observer.observe(container)
        scheme.addEventListener('change', resize)
        resize()
        return () => {
            scheme.removeEventListener('change', resize)
            observer.disconnect()
            chart.dispose()
        }
    }, [rows])

    return <div className="max-h-96 overflow-y-auto">
        <div ref={element} role="img" aria-label="基金盈亏贡献（元），详细金额见下表"
            className="text-muted-foreground" style={{ height: rows.length * 42 }} />
    </div>
}
