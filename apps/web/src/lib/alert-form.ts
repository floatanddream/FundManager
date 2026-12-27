import type { AlertBaseline, AlertCondition, AlertFrequency, AlertFundSummary, AlertPauseReason } from '@fundmanager/contracts'

export const conditionLabels: Record<AlertCondition, string> = {
    navBelow: '估值跌至',
    navAbove: '估值涨至',
    dailyDrop: '日跌幅达到',
    dailyRise: '日涨幅达到',
    relativeDrop: '相对基准下跌',
    relativeRise: '相对基准上涨',
    holdingLoss: '持仓亏损达到',
}

export const frequencyLabels: Record<AlertFrequency, string> = {
    once: '仅提醒一次',
    daily: '每日一次',
    eachCrossing: '每次触发',
}

export const pauseLabels: Record<AlertPauseReason, string> = {
    marketClosed: '休市中',
    missingEstimate: '暂无估值',
    staleEstimate: '估值已过期',
    calendarUnavailable: '交易日历暂不可用',
    missingPreviousNav: '缺少上一确认净值',
    missingConfirmedNav: '缺少确认净值',
    noPosition: '当前未持有',
    missingCost: '缺少持仓成本',
}

/** 仅新建相对规则需要即时行情。已有规则编辑时继续使用原基准。 */
export function conditionDisabledReason(condition: AlertCondition, summary: AlertFundSummary): string | null {
    if (condition === 'holdingLoss') return summary.position ? null : '未持有'
    if (!summary.intradaySupported) return '不支持盘中预警'
    if (condition !== 'relativeDrop' && condition !== 'relativeRise') return null
    if (summary.estimateStatus === 'available' && summary.estimate) return null
    return summary.estimateStatus === 'marketClosed' ? '休市中' : '请先更新估值'
}

/** 净值保留至多八位小数，百分比至多四位；下跌或亏损幅度不能超过 100%。 */
export function parseAlertThreshold(value: string, condition: AlertCondition): number | null {
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount <= 0) return null
    const decimals = condition === 'navBelow' || condition === 'navAbove' ? 8 : 4
    if (Number(amount.toFixed(decimals)) !== amount) return null
    if (amount > 100 && (condition === 'dailyDrop' || condition === 'relativeDrop' || condition === 'holdingLoss')) return null
    return amount
}

/** 仅供弹窗预览，日涨跌以估值日之前的确认净值为准，已锁定的相对基准优先于当前行情。 */
export function previewAlertNav(
    condition: AlertCondition, threshold: number, summary: AlertFundSummary, baseline?: AlertBaseline | null,
): number | null {
    if (condition === 'navAbove' || condition === 'navBelow') return null
    const { position } = summary
    if (condition === 'holdingLoss') {
        return position && position.shares > 0 && position.cost > 0 ? position.cost / position.shares * (1 - threshold / 100) : null
    }
    const current = summary.estimateStatus === 'available' ? summary.estimate : null
    const base = condition === 'dailyDrop' || condition === 'dailyRise' ? summary.previousNav : baseline ?? current
    const direction = condition === 'dailyDrop' || condition === 'relativeDrop' ? -1 : 1
    return base ? base.nav * (1 + direction * threshold / 100) : null
}
