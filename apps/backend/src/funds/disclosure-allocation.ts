import type { AllocationSummary, PortfolioAllocation } from '@fundmanager/contracts'

/** 补算未披露资产及负债净额，保留基金原始的占净值比例。
 *
 * @param row 同一报告期披露的各类资产比例
 * @returns 增加其他资产及负债净额的配置汇总
 */
export function summarizeAllocation(row: PortfolioAllocation): AllocationSummary {
    const { stock, bond, cash, depositaryReceipts } = row
    const other = stock === null || bond === null || cash === null ? null
        : Number((100 - stock - bond - cash - (depositaryReceipts ?? 0)).toFixed(2))
    return { ...row, other }
}
