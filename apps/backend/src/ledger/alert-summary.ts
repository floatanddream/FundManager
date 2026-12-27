import type { AlertFundSummary, AlertPauseReason } from '@fundmanager/contracts'
import type { CatalogStore } from '../funds/catalog-types.js'
import type { AlertContext } from './alert-context.js'
import { calculatePosition } from './calculations.js'
import type { LedgerStore } from './store.js'

/**
 * 根据已保存的公共行情和当前账本计算预警设置摘要。
 *
 * @param store 当前账本存储
 * @param userId 认证后的账本用户编号
 * @param fundCode 已通过目录校验的基金代码
 * @param fundName 目录中的基金名称
 * @param context 当前交易时段与报价有效时间
 * @param catalog 提供基金类型及未持有基金的确认净值
 * @returns 休市时保留最后估值，缺少对应基准时暂停有关条件
 */
export function buildAlertSummary(
    store: LedgerStore, userId: string, fundCode: string, fundName: string, context: AlertContext,
    catalog: CatalogStore | null
): AlertFundSummary {
    const catalogQuote = catalog?.getQuote(fundCode)
    const intradaySupported = !catalog?.getFund(fundCode)?.fundType?.includes('货币')
    const estimate = store.getLastEstimate(fundCode)
    const { trades, quotes } = store.getFundData(userId, fundCode)
    const storedQuote = quotes.get(fundCode) ?? null
    const confirmed = catalogQuote && (!storedQuote || catalogQuote.navDate > storedQuote.navDate)
        ? { ...catalogQuote, source: 'confirmed' as const } : storedQuote
    const active = trades.filter((trade) => !trade.voided)
    const balance = active.length ? calculatePosition(active, confirmed) : null
    const position = balance && balance.shares > 0 ? {
        shares: balance.shares,
        value: confirmed ? balance.value : null,
        cost: balance.cost,
        returnPercent: confirmed && balance.cost > 0 ? (balance.value / balance.cost - 1) * 100 : null
    } : null
    const valid = estimate && context.market === 'open' && context.validSince
        && Date.parse(estimate.estimatedAt) >= context.validSince.getTime()
        && Date.parse(estimate.estimatedAt) <= context.now.getTime()
    const estimateStatus = context.market === 'unknown' ? 'calendarUnavailable' : context.market === 'closed' ? 'marketClosed'
        : !estimate ? 'missingEstimate' : valid ? 'available' : 'staleEstimate'
    // 估值日已有确认净值时仍需查更早的净值，避免使用当日净值计算日涨跌幅。
    const previous = valid ? store.getNavHistory(fundCode, '0000-01-01', 2)
        .filter((quote) => quote.navDate < estimate.tradeDate).at(-1) : undefined
    const previousNav = valid && confirmed && confirmed.navDate < estimate.tradeDate
        && (!previous || confirmed.navDate > previous.navDate) ? confirmed : previous
    const dailyChangePercent = valid && previousNav ? (estimate.nav / previousNav.nav - 1) * 100 : null
    const rules = store.alerts.list(userId, fundCode).map((rule) => {
        let pauseReason: AlertPauseReason | null = null
        if (rule.condition === 'holdingLoss') {
            pauseReason = !position ? 'noPosition' : !confirmed ? 'missingConfirmedNav'
                : position.cost <= 0 ? 'missingCost' : null
        } else if (estimateStatus !== 'available') {
            pauseReason = estimateStatus
        } else if ((rule.condition === 'dailyDrop' || rule.condition === 'dailyRise') && !previousNav) {
            pauseReason = 'missingPreviousNav'
        }
        return { ...rule, fundName, pauseReason }
    })
    return {
        fundCode, fundName, intradaySupported, estimateStatus,
        previousNav: previousNav ? { nav: previousNav.nav, navDate: previousNav.navDate } : null,
        estimate: estimate ? { nav: estimate.nav, estimatedAt: estimate.estimatedAt } : null,
        dailyChangePercent,
        confirmedNav: confirmed ? { nav: confirmed.nav, navDate: confirmed.navDate } : null,
        position, rules
    }
}
