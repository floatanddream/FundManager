import type { PortfolioAllocation, StockReport } from '@fundmanager/contracts'
import { getBeijingDate } from './trading-calendar.js'

export interface Allocation {
    reportDate: string;    //报告截止日期(必填)

    stock: number;    //股票占净值百分比(必填)

    bond: number;    //债券占净值百分比(必填)

    cash: number;    //现金占净值百分比(必填)
}

export interface Portfolio {
    retryIndustries?: boolean;    //行业源暂时不可用(非必填)

    retryHoldings?: boolean;    //资产配置已取到，股票明细需重试(非必填)

    allocations: PortfolioAllocation[];    //近期资产配置(必填)

    reports: StockReport[];    //最近十二期持仓，按报告日去重(必填)
}

/**
 * 保存前按报告日核对股票占比，避免仅披露前十只时当成完整持仓。
 * @param baseUrl 内部采集服务地址
 * @param code 已校验的基金代码
 * @param signal 服务关闭时取消网络请求
 * @param overseas 非境内或市场信息不确定时停用代码匹配
 * @returns 经核对可用于组合计算的公开报告
 */
export async function fetchPortfolio(baseUrl: string, code: string, signal: AbortSignal, overseas = false): Promise<Portfolio> {
    const url = new URL('/v1/funds/' + code + '/portfolio', baseUrl)
    if (overseas) url.searchParams.set('overseas', '1')
    // 十二期可能跨四个自然年，另需资产配置和行业分类各一次。
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(65000)]), redirect: 'error' })
    if (!response.ok) throw new Error('持仓采集失败，HTTP ' + response.status)
    const data = await response.json() as Portfolio
    if (!Array.isArray(data?.allocations) || !Array.isArray(data.reports)) throw new Error('缺少资产或持仓列表')
    if (data.allocations.length > 12 || new Set(data.allocations.map((row) => row.reportDate)).size !== data.allocations.length
        || new Set(data.reports.map((row) => row.reportDate)).size !== data.reports.length) {
        throw new Error('披露报告期重复或超过十二期')
    }
    const today = getBeijingDate()
    for (const row of data.allocations) {
        if (!/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(row.reportDate) || row.reportDate > today
            || ![row.stock, row.bond, row.cash, row.depositaryReceipts ?? null].every(validWeight)) {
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
                || !Number.isFinite(stock.weight) || stock.weight <= 0 || stock.weight > 100
                || (stock.market !== undefined && stock.market !== 'CN' && stock.market !== 'unknown')
                || (stock.industry !== null && (typeof stock.industry !== 'string' || !stock.industry.trim()))) {
                throw new Error('股票持仓明细无效')
            }
            if (overseas || stock.market === 'unknown') {
                stock.market = 'unknown'
                stock.industry = null
            }
            total += stock.weight
            codes.add(stock.code)
        }
        const tolerance = (codes.size + 1) * 0.005 + 1e-8
        const halfYear = /-(06-30|12-31)$/.test(report.reportDate)
        const receipts = allocation.depositaryReceipts ?? 0
        const exceeds = allocation.stock !== null && total > allocation.stock + receipts + tolerance
        if (overseas) report.full = false
        if (exceeds || (report.full && (allocation.stock === null || !halfYear || codes.size >= 100
            || receipts > 0 || Math.abs(total - allocation.stock) > tolerance))) {
            throw new Error('股票明细无法与同期仓位核对')
        }
    }
    return data
}

function validWeight(value: number | null): boolean {
    return value === null || (Number.isFinite(value) && value >= 0)
}
