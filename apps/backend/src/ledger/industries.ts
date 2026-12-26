import type { LedgerStore, OverlapReport } from './store.js'
import { unmatchedReason } from './asset-overlap.js'
import type { AllocationResponse, AssetIndustriesResponse, IndustryReport } from '@fundmanager/contracts'
import type { Position } from './types.js'

type AssetIndustry = AssetIndustriesResponse['industries'][number]

/** 与重叠分析共用逐只证券的身份判断，缺行业分类仅影响行业覆盖率。 */
export function stockIndustries(fundCode: string, data: OverlapReport): IndustryReport | null {
    if (!data.report) return null
    const groups = new Map<string, Required<IndustryReport['industries'][number]>>()
    for (const stock of data.report.stocks) {
        const name = stock.industry
        if (!name || unmatchedReason(stock, data.fundType, data.fundName ?? '')) continue
        const group = groups.get(name) ?? { name, weight: 0, stocks: [] as string[] }
        group.weight += stock.weight
        group.stocks.push(stock.name + ' ' + stock.code)
        groups.set(name, group)
    }
    const industries = [...groups.values()].sort((a, b) => b.weight - a.weight)
    return { fundCode, reportDate: data.report.reportDate, industries }
}

/**
 * 按每只持仓自己的报告期折算行业金额，未披露的基金也计入组合总市值。
 *
 * @param positions 当前仍持有的基金，估值和名称与资产列表一致
 * @param reports 按基金代码索引的最新有效报告
 * @returns 以组合总市值为分母的行业占比及各基金贡献
 */
export function summarizeIndustries(positions: Position[], reports: Map<string, IndustryReport>): AssetIndustriesResponse {
    const groups = new Map<string, AssetIndustry>()
    const funds: AssetIndustriesResponse['funds'] = []
    let totalCents = 0
    let coveredCents = 0

    for (const { fundCode, fundName, value } of positions) {
        const cents = Math.round(value * 100)
        totalCents += cents
        const report = reports.get(fundCode)
        funds.push({ fundCode, fundName, reportDate: report?.reportDate ?? null })
        if (!report || !cents) continue

        // 对累计金额取整再求差，避免多个行业分别四舍五入后超出基金市值。
        let cumulativeWeight = 0
        let allocated = 0
        for (const { name, weight, stocks } of report.industries) {
            cumulativeWeight += weight
            const next = Math.round(cents * cumulativeWeight / 100)
            const contribution = next - allocated
            allocated = next
            if (!contribution) continue
            const group: AssetIndustry = groups.get(name) ?? { name, value: 0, weight: 0, funds: [] }
            group.value += contribution
            group.funds.push({ fundCode, fundName, stocks, reportDate: report.reportDate, value: contribution / 100 })
            groups.set(name, group)
        }
        coveredCents += allocated
    }

    const industries = [...groups.values()].sort((a, b) => b.value - a.value)
    for (const industry of industries) {
        industry.weight = Math.round(industry.value * 10000 / totalCents) / 100
        industry.value /= 100
        industry.funds.sort((a, b) => b.value - a.value)
    }
    const coverage = totalCents ? Math.round(coveredCents * 10000 / totalCents) : 0
    return {
        totalValue: totalCents / 100,
        coverage: coverage / 100,
        unknownValue: (totalCents - coveredCents) / 100,
        unknownWeight: totalCents ? (10000 - coverage) / 100 : 0,
        industries,
        funds
    }
}

/** 将各持仓的股票、债券和现金分别折算，负债等差额保留符号，未披露单列。 */
export function summarizeAllocation(positions: Position[], store: LedgerStore): AllocationResponse {
    let total = 0
    let stock = 0
    let bond = 0
    let cash = 0
    let unknown = 0
    const funds = positions.map(({ fundCode, fundName, value }) => {
        const cents = Math.round(value * 100)
        total += cents
        const row = store.getAllocation(fundCode)
        if (row) {
            stock += cents * row.stock / 100
            bond += cents * row.bond / 100
            cash += cents * row.cash / 100
        } else {
            unknown += cents
        }
        return { fundCode, fundName, reportDate: row?.reportDate ?? null }
    })
    const values = [Math.round(stock), Math.round(bond), Math.round(cash), unknown]
    values.push(total - values.reduce((sum, value) => sum + value, 0))
    const items = ['股票', '债券', '现金', '未披露', '其他资产及负债净额'].map((name, i) => ({
        name, value: values[i] / 100, weight: total ? Math.round(values[i] * 10000 / total) / 100 : 0
    }))
    return { totalValue: total / 100, funds, items }
}
