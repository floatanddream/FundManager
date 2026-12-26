export type OverlapView = 'full' | 'latest'

export interface AssetOverlapQuery {
    view?: OverlapView    //未指定时只取最近完整持仓(非必填)
}

export interface UnmatchedReason {
    reason: 'unknownMarket' | 'invalidCode' | 'missingFundType'    //每只未匹配证券仅计一个原因(必填)

    count: number    //因该原因排除的证券数(必填)
}

export interface OverlapFund {
    fundCode: string    //基金代码(必填)

    fundName: string    //基金名称(必填)

    marketValue: number    //当前持仓市值，元(必填)

    portfolioWeight: number    //占组合总市值百分比(必填)

    reportDate: string | null    //报告截止日，缺报告时为空(必填)

    scope: 'full' | 'partial' | 'missing' | 'noStocks'    //完整、部分、缺报告或无股票(必填)

    disclosedStockCount: number    //披露股票数(必填)

    unmatchedStockCount: number    //无法确认证券身份的股票数(必填)

    unmatchedReasons: UnmatchedReason[]    //无法确认证券身份的原因分布(必填)

    unclassifiedStockCount: number    //可匹配但缺申万二级行业的股票数(必填)

    isFeeder: boolean    //是否为联接基金，仅统计直接持股(必填)
}

export interface OverlapContribution {
    fundCode: string    //基金代码(必填)

    fundName: string    //基金名称(必填)

    reportDate: string    //该基金的持仓报告截止日(必填)

    stockWeight: number    //股票占基金净值百分比(必填)

    weight: number    //该笔贡献占组合总市值百分比(必填)

    estimatedValue: number    //按当前基金市值折算的金额，元(必填)
}

export interface OverlapStock {
    market: 'CN'    //已核实的证券市场(必填)

    stockCode: string    //证券代码(必填)

    stockName: string    //证券名称(必填)

    industry: string | null    //申万二级行业，未分类时为空(必填)

    weight: number    //占组合总市值百分比(必填)

    estimatedValue: number    //各基金折算金额合计，元(必填)

    fundCount: number    //共同持有的基金数(必填)

    contributions: OverlapContribution[]    //按折算金额降序的贡献明细(必填)
}

export interface AssetOverlapResponse {
    view: OverlapView    //所选报告范围(必填)

    totalValue: number    //当前组合总市值，含缺报告基金，元(必填)

    fundCount: number    //当前持有基金数(必填)

    comparableFundCount: number    //至少有一只可匹配股票的基金数(必填)

    overlapCount: number    //至少两只基金共同持有的股票数(必填)

    mixedReportDates: boolean    //所选报告是否跨期(必填)

    funds: OverlapFund[]    //各持有基金披露情况(必填)

    stocks: OverlapStock[]    //按组合权重降序的重叠股票(必填)
}
