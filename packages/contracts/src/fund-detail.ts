import type { FundListItem, FundFiltersResponse } from './funds.js'
import type { FundPeriod } from './profit-trend.js'
import type { EtfMarket } from './fund-history.js'

export interface FundProfileDetails {
    fullName: string    //基金全称(必填)

    company: string | null    //管理人(必填，可为空)

    managers: string[] | null    //基金经理(必填，可为空)

    establishedOn: string | null    //成立日期(必填，可为空)

    netAssetsYi: number | null    //净资产规模，亿元(必填，可为空)

    reportDate: string | null    //规模报告日(必填，可为空)

    benchmark: string | null    //业绩比较基准原文(必填，可为空)
}

export interface FundProfileStatus {
    riskLabel: string | null    //来源风险标签(必填，可为空)

    tradingStatus: string[] | null    //平台交易状态(必填，可为空)
}

export interface FundDetailResponse {
    isEtf: boolean | null    //交易所名单从未成功同步时身份未知(必填，可为空)

    market: EtfMarket | null    //上市市场(必填，可为空)

    basic: Pick<FundListItem, 'fundCode' | 'fundName' | 'fundType'>    //本地目录(必填)

    quote: (Pick<FundListItem, 'nav' | 'navDate' | 'dailyChangePercent'> & { cumulativeNav: number | null }) | null    //行情(必填，可为空)

    profile: FundProfileDetails | null    //档案(必填，可为空)

    status: FundProfileStatus | null    //风险和交易状态(必填，可为空)

    tags: Pick<FundFiltersResponse, 'industries' | 'concepts'>    //主题(必填)

    holding: { isHeld: boolean; shares: number }    //当前账本的剩余份额(必填)

    refreshing: boolean    //资料正在后台更新，完成后停止轮询(必填)

    profileUpdatedAt: string | null    //档案更新时间(必填，可为空)

    statusUpdatedAt: string | null    //状态更新时间(必填，可为空)
}

export type ReturnPeriod = Exclude<FundPeriod, 'custom'>

export interface FundReturnsResponse {
    fundCode: string    //基金代码(必填)

    asOf: string | null    //最近有效净值日期(必填，可为空)

    returns: Record<ReturnPeriod, number | null>    //区间涨跌幅，百分点，缺少数据为 null(必填)

    source: 'collector' | 'unavailable' | 'unsupported'    //数据可用性(必填)
}
