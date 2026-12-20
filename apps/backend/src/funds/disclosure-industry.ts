import type { IndustrySummary, StockReport } from '@fundmanager/contracts'

/** 按申万二级行业汇总当期境内持仓，覆盖率以基金净值为分母。 */
export function summarizeIndustry(report: StockReport): IndustrySummary {
    const industries = new Map<string, IndustrySummary['industries'][number]>()
    let coverage = 0
    for (const stock of report.stocks) {
        if (stock.market === 'unknown' || !stock.industry) continue
        const industry = industries.get(stock.industry) ?? { name: stock.industry, weight: 0, stocks: [] }
        industry.weight += stock.weight
        industry.stocks.push({ code: stock.code, name: stock.name, weight: stock.weight })
        industries.set(stock.industry, industry)
        coverage += stock.weight
    }
    return {
        reportDate: report.reportDate,
        full: report.full,
        coverage: coverage ? Number(coverage.toFixed(2)) : null,
        industries: [...industries.values()].map((industry) => ({
            ...industry,
            weight: Number(industry.weight.toFixed(2)),
            stocks: industry.stocks.sort((left, right) => right.weight - left.weight),
        })).sort((left, right) => right.weight - left.weight || left.name.localeCompare(right.name, 'zh-CN')),
    }
}
