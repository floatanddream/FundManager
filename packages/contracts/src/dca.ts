export type DcaFrequency = 'day' | 'week' | 'month'

export interface FundDcaRequest {
    startDate: string    //开始日期，包含(必填)

    endDate: string    //结束日期，包含(必填)

    frequency: DcaFrequency    //定投频率(必填)

    amount: number    //每期投入金额，元(必填)

    feeRate: number    //申购费率，小数(必填)

    dividendMode: 'cash' | 'reinvest'    //分红处理方式(必填)
}

export interface FundDcaPoint {
    date: string    //净值日期(必填)

    invested: number    //累计投入金额，元(必填)

    value: number    //模拟持仓市值，元(必填)
}

export interface FundDcaResponse {
    fundCode: string    //基金代码(必填)

    status: 'ready' | 'partial' | 'unavailable'    //数据状态(必填)

    invested: number    //累计投入金额，元(必填)

    value: number    //期末模拟市值，元(必填)

    dividends: number    //累计现金分红，元(必填)

    receivable: number    //已除息未发放的应收现金，元(必填)

    profit: number    //累计收益，元(必填)

    returnPercent: number    //投入收益率，百分比(必填)

    xirrPercent: number | null    //年化收益率，百分比(必填，可为空)

    actualContributions: number    //实际定投次数(必填)

    skippedPeriods: number    //缺少净值而跳过的期数(必填)

    points: FundDcaPoint[]    //投入金额与市值走势(必填)

    warnings: string[]    //数据限制提示(必填)
}
