import type { StockReport, TopHoldingsSummary } from '@fundmanager/contracts'

/**
 * 按证券代码比较最近可比报告的前十。上期排名在十名以外的证券仍可用已披露权重计算变化。
 * @param reports 各期正权重持仓
 * @returns 按日期倒序的前十合计、名次变化与权重变化（百分点）
 */
export function summarizeTopHoldings(reports: StockReport[]): TopHoldingsSummary[] {
    const ordered = reports.map((report) => ({
        ...report,
        stocks: [...report.stocks].sort((a, b) => b.weight - a.weight || a.code.localeCompare(b.code))
    })).sort((a, b) => b.reportDate.localeCompare(a.reportDate))

    return ordered.map((report) => {
        const top = report.stocks.slice(0, 10)
        const previous = ordered.find((row) => row.reportDate < report.reportDate && (row.full || row.stocks.length >= 10))
        const comparable = top.some((stock) => stock.market !== 'unknown')
            && previous?.stocks.some((stock) => stock.market !== 'unknown')
        return {
            reportDate: report.reportDate,
            previousDate: comparable && previous ? previous.reportDate : null,
            full: report.full,
            total: Number(top.reduce((sum, stock) => sum + stock.weight, 0).toFixed(2)),
            stocks: top.map(({ code, name, weight, market }) => {
                const index = previous?.stocks.findIndex((stock) => stock.code === code) ?? -1
                const prior = previous?.stocks[index]
                const matched = comparable && market !== 'unknown' && prior?.market !== 'unknown'
                return {
                    code, name, weight,
                    change: matched && prior ? Number((weight - prior.weight).toFixed(2)) : null,
                    entered: Boolean(matched && (index < 0 || index >= 10))
                }
            })
        }
    })
}
