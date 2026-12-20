import type { FundPortfolioResponse, PortfolioAllocation, PortfolioStock } from './fund-portfolio.js'

export interface AllocationSummary extends PortfolioAllocation {
    other: number | null    //其他资产及负债净额占比，允许负数(必填，可为空)
}

type Holding = Pick<PortfolioStock, 'code' | 'name' | 'weight'>

export interface IndustrySummary {
    reportDate: string    //报告截止日(必填)

    full: boolean    //是否为完整持仓(必填)

    coverage: number | null    //已分类证券占基金净值百分比(必填，可为空)

    industries: {
        name: string    //申万二级行业(必填)

        weight: number    //行业占基金净值百分比(必填)

        stocks: Holding[]    //对应持股(必填)
    }[]    //按占比降序的已分类行业(必填)
}

export interface TopHoldingsSummary {
    reportDate: string    //报告截止日(必填)

    previousDate: string | null    //可比报告截止日(必填，可为空)

    full: boolean    //是否为完整持仓(必填)

    total: number    //前十合计占基金净值百分比(必填)

    stocks: (Holding & {
        change: number | null    //较上期变化的百分点(必填，可为空)

        entered: boolean    //是否新进前十(必填)
    })[]    //按占比降序的前十只证券(必填)
}

export interface FundDisclosureResponse extends Pick<FundPortfolioResponse, 'fundCode' | 'refreshing' | 'status'> {
    allocations: AllocationSummary[]    //资产配置，按报告日倒序(必填)

    industries: IndustrySummary[]    //行业分布，按报告日倒序(必填)

    topHoldings: TopHoldingsSummary[]    //重仓及变化，按报告日倒序(必填)
}
