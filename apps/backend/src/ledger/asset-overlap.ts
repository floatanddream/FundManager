import type { AssetOverlapResponse, OverlapFund, OverlapStock, OverlapView, PortfolioStock, UnmatchedReason } from '@fundmanager/contracts'

export interface OverlapInput {
    fundCode: string;    //持有基金代码(必填)

    fundName: string;    //持有基金名称(必填)

    fundType: string | null;    //本地目录中的基金类型(必填，可为空)

    marketValue: number;    //当前基金市值，单位元(必填)

    reportDate: string | null;    //所选报告日期，缺报告时为空(必填)

    scope: OverlapFund['scope'];    //所选报告的披露状态(必填)

    isFeeder: boolean;    //是否为联接基金(必填)

    stocks: PortfolioStock[];    //所选报告全部已披露股票(必填)
}

interface StockGroup {
    stock: OverlapStock;    //尚未舍入的股票汇总(必填)

    nameDate: string;    //当前名称的报告日(必填)

    industryDate: string;    //当前已知行业的报告日(必填)
}

/**
 * 结合基金目录核实历史披露，防止旧数据的默认境内标记导致误匹配。
 *
 * @param stock 报告中的原始证券
 * @param fundType 本地目录中的基金类型
 * @param fundName 基金名称，用于识别境外基金
 * @returns 无法匹配的首个原因，身份明确时为空
 */
export function unmatchedReason(stock: PortfolioStock, fundType: string | null, fundName: string): UnmatchedReason['reason'] | null {
    if (!/^\d{6}$/.test(stock.code)) return 'invalidCode'
    if (!fundType?.trim()) return 'missingFundType'
    if (/QDII|海外|境外/i.test(fundType + fundName) || stock.market !== 'CN') return 'unknownMarket'
    return null
}

// 汇总结束后再按接口展示精度舍入。
function round(value: number, digits: number): number {
    const scale = 10 ** digits
    return Math.round((value + Number.EPSILON) * scale) / scale
}

/**
 * 汇总当前持有基金直接披露的共同股票及各基金贡献。
 *
 * @param view 本次选择的报告范围
 * @param inputs 每只持有基金对应的目录信息和所选报告
 * @returns 按组合权重排序的重叠股票及全部持有基金的披露状态
 */
export function calculateOverlap(view: OverlapView, inputs: OverlapInput[]): AssetOverlapResponse {
    const total = inputs.reduce((sum, fund) => sum + fund.marketValue, 0)
    const groups = new Map<string, StockGroup>()
    const funds: OverlapFund[] = []
    const dates = new Set<string>()
    let comparableFundCount = 0

    for (const fund of inputs) {
        const portfolioWeight = total > 0 ? fund.marketValue / total * 100 : 0
        let unmatchedStockCount = 0
        let unclassifiedStockCount = 0
        const reasons = new Map<UnmatchedReason['reason'], number>()
        let comparable = false
        const seen = new Set<string>()
        if (fund.reportDate) dates.add(fund.reportDate)

        for (const stock of fund.stocks) {
            const reason = unmatchedReason(stock, fund.fundType, fund.fundName)
            if (reason || !fund.reportDate) {
                unmatchedStockCount++
                if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1)
                continue
            }

            if (seen.has(stock.code)) continue
            seen.add(stock.code)
            comparable = true
            if (!stock.industry) unclassifiedStockCount++
            const key = `CN:${stock.code}`
            const estimatedValue = fund.marketValue * stock.weight / 100
            const weight = total > 0 ? estimatedValue / total * 100 : 0
            let group = groups.get(key)
            if (!group) {
                group = {
                    stock: {
                        market: 'CN',
                        stockCode: stock.code,
                        stockName: stock.name,
                        industry: stock.industry,
                        weight: 0,
                        estimatedValue: 0,
                        fundCount: 0,
                        contributions: []
                    },
                    nameDate: fund.reportDate,
                    industryDate: stock.industry ? fund.reportDate : ''
                }
                groups.set(key, group)
            } else {
                if (stock.name && fund.reportDate > group.nameDate) {
                    group.stock.stockName = stock.name
                    group.nameDate = fund.reportDate
                }
                if (stock.industry && fund.reportDate > group.industryDate) {
                    group.stock.industry = stock.industry
                    group.industryDate = fund.reportDate
                }
            }

            group.stock.weight += weight
            group.stock.estimatedValue += estimatedValue
            group.stock.fundCount++
            group.stock.contributions.push({
                fundCode: fund.fundCode,
                fundName: fund.fundName,
                reportDate: fund.reportDate,
                stockWeight: stock.weight,
                weight,
                estimatedValue
            })
        }

        if (comparable) comparableFundCount++
        funds.push({
            fundCode: fund.fundCode,
            fundName: fund.fundName,
            marketValue: round(fund.marketValue, 2),
            portfolioWeight: round(portfolioWeight, 6),
            reportDate: fund.reportDate,
            scope: fund.scope,
            disclosedStockCount: fund.stocks.length,
            unmatchedStockCount,
            unmatchedReasons: Array.from(reasons, ([reason, count]) => ({ reason, count })),
            unclassifiedStockCount,
            isFeeder: fund.isFeeder
        })
    }

    const stocks = [...groups.values()]
        .map((group) => group.stock)
        .filter((stock) => stock.fundCount >= 2)
        .sort((a, b) => b.weight - a.weight || a.stockCode.localeCompare(b.stockCode))
        .map((stock) => ({
            ...stock,
            weight: round(stock.weight, 6),
            estimatedValue: round(stock.estimatedValue, 2),
            contributions: stock.contributions
                .sort((a, b) => b.estimatedValue - a.estimatedValue || a.fundCode.localeCompare(b.fundCode))
                .map((item) => ({
                    ...item,
                    stockWeight: round(item.stockWeight, 6),
                    weight: round(item.weight, 6),
                    estimatedValue: round(item.estimatedValue, 2)
                }))
        }))

    return {
        view,
        totalValue: round(total, 2),
        fundCount: funds.length,
        comparableFundCount,
        overlapCount: stocks.length,
        mixedReportDates: dates.size > 1,
        funds,
        stocks
    }
}
