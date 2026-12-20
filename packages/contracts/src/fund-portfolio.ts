/** 缺项保留为空，所有权重均以同期基金净值为分母。 */
export interface PortfolioAllocation {
    reportDate: string    //报告截止日(必填)

    stock: number | null    //股票占比(必填，可为空)

    bond: number | null    //债券占比(必填，可为空)

    cash: number | null    //现金占比(必填，可为空)

    depositaryReceipts?: number | null    //存托凭证占比(非必填，可为空)
}

export interface PortfolioStock {
    code: string    //证券代码(必填)

    name: string    //证券名称(必填)

    weight: number    //占基金净值百分比(必填)

    industry: string | null    //报告日申万二级行业(必填，可为空)

    market?: 'CN' | 'unknown'    //仅明确为境内股票时使用申万分类(非必填)
}

export interface StockReport {
    reportDate: string    //报告截止日(必填)

    full: boolean    //是否为已核对完整的半年报或年报(必填)

    stocks: PortfolioStock[]    //已披露正权重持仓，按权重降序排列(必填)
}

export interface FundPortfolioResponse {
    fundCode: string    //基金代码(必填)

    allocations: PortfolioAllocation[]    //最近十二期资产配置，按日期倒序排列(必填)

    reports: StockReport[]    //有证券明细的报告，按日期倒序排列(必填)

    refreshing: boolean    //是否正在后台采集(必填)

    status: 'ready' | 'pending' | 'empty' | 'partial' | 'unavailable'    //本次同步状态(必填)
}
