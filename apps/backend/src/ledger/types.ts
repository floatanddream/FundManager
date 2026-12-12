import type { NavSource, TradeType } from '@fundmanager/contracts'

/** 账本中的基金交易记录。 */
export interface Trade {
    id: string;    //交易编号(必填)

    userId: string;    //账本用户编号(必填)

    fundCode: string;    //基金代码(必填)

    fundName: string;    //基金名称(必填)

    type: TradeType;    //交易类型(必填)

    date: string;    //交易日期(必填)

    shares: number;    //交易份额(必填)

    nav: number;    //成交净值(必填)

    fee: number;    //交易手续费(必填)

    createdAt: string;    //记录创建时间(必填)
}

/** 基金最近一次确认净值。 */
export interface Quote {
    nav: number;    //单位净值(必填)

    navDate: string;    //净值日期(必填)

    source: 'confirmed';    //净值来源(必填)
}

/** 单只基金在当前账本中的汇总持仓。 */
export interface Position {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //基金名称(必填)

    shares: number;    //持有份额(必填)

    cost: number;    //剩余持有成本(必填)

    nav: number;    //用于估值的单位净值(必填)

    navDate: string;    //净值或交易日期(必填)

    value: number;    //持仓市值(必填)

    holdingProfit: number;    //持有盈亏(必填)

    realizedProfit: number;    //累计已实现盈亏(必填)

    navSource: NavSource;    //估值净值来源(必填)
}

export interface IntradayEstimate {
    fundCode: string;    //基金代码(必填)

    tradeDate: string;    //北京时间交易日(必填)

    estimatedAt: string;    //上游估算时间，标准化为 UTC ISO 字符串(必填)

    nav: number;    //预估单位净值(必填)

    changePercent: number;    //预估涨跌幅，1.5 表示 1.5%(必填)
}
