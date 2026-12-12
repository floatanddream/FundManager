import { getBeijingDate } from './trading-calendar.js'

export interface Allocation {
    reportDate: string;    //报告截止日期(必填)

    stock: number;    //股票占净值百分比(必填)

    bond: number;    //债券占净值百分比(必填)

    cash: number;    //现金占净值百分比(必填)
}

interface Stock {
    code: string;    //股票代码(必填)

    name: string;    //股票名称(必填)

    weight: number;    //占基金净值百分比(必填)

    industry: string | null;    //报告日申万二级行业，无法匹配时为空(必填)
}

interface StockReport {
    reportDate: string;    //报告截止日(必填)

    full: boolean;    //能与同日股票仓位核对的半年报或年报(必填)

    stocks: Stock[];    //本期有披露权重的股票(必填)
}

export interface Portfolio {
    retryHoldings?: boolean;    //资产配置已取到，股票或分类需重试(非必填)

    allocations: Allocation[];    //近期资产配置(必填)

    reports: StockReport[];    //最新季度与最近完整报告，按报告日去重(必填)
}

/**
 * 保存前按报告日核对股票占比，避免仅披露前十只时当成完整持仓。
 * @param baseUrl 内部采集服务地址
 * @param code 已校验的持仓基金代码
 * @param signal 服务关闭时取消网络请求
 * @returns 经核对可用于组合计算的公开报告
 */
export async function fetchPortfolio(baseUrl: string, code: string, signal: AbortSignal): Promise<Portfolio> {
    const url = new URL('/v1/funds/' + code + '/portfolio', baseUrl)
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]), redirect: 'error' })
    if (!response.ok) throw new Error('持仓采集失败，HTTP ' + response.status)
    const data = await response.json() as Portfolio
    if (!Array.isArray(data?.allocations) || !Array.isArray(data.reports)) throw new Error('缺少资产或持仓列表')
    const today = getBeijingDate()
    for (const row of data.allocations) {
        if (!/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(row.reportDate) || row.reportDate > today
            || ![row.stock, row.bond, row.cash].every((value) => Number.isFinite(value) && value >= 0)) {
            throw new Error('资产配置日期或比例无效')
        }
    }
    for (const report of data.reports) {
        const allocation = data.allocations.find((row) => row.reportDate === report.reportDate)
        if (!allocation || !Array.isArray(report.stocks) || !report.stocks.length || typeof report.full !== 'boolean') {
            throw new Error('持仓缺少同期资产配置或股票明细')
        }
        const codes = new Set<string>()
        let total = 0
        for (const stock of report.stocks) {
            if (typeof stock.code !== 'string' || !stock.code.trim() || codes.has(stock.code)
                || typeof stock.name !== 'string' || !stock.name.trim()
                || !Number.isFinite(stock.weight) || stock.weight <= 0
                || (stock.industry !== null && (typeof stock.industry !== 'string' || !stock.industry.trim()))) {
                throw new Error('股票持仓明细无效')
            }
            total += stock.weight
            codes.add(stock.code)
        }
        const tolerance = (codes.size + 1) * 0.005 + 1e-8
        const halfYear = /-(06-30|12-31)$/.test(report.reportDate)
        if (total > 100 + 1e-8 || total > allocation.stock + tolerance
            || (report.full && (!halfYear || codes.size >= 100 || Math.abs(total - allocation.stock) > tolerance))) {
            throw new Error('股票明细无法与同期仓位核对')
        }
    }
    return data
}
