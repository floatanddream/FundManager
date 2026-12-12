interface OrderInput {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //基金名称(必填)

    date: string;    //申请日期(必填)

    expectedDate?: string;    //平台预计确认日期(非必填)
}

export type CreateTradeOrderRequest = OrderInput & ({
    type: 'buy';    //申购申请(必填)

    amount: number;    //申请金额(必填)
} | {
    type: 'sell';    //赎回申请(必填)

    shares: number;    //申请赎回份额(必填)
})

export interface ConfirmTradeOrderRequest {
    date: string;    //实际确认日期(必填)

    shares?: number;    //申购确认份额，赎回沿用申请份额(申购必填)

    nav: number;    //成交单位净值(必填)

    fee: number;    //实际手续费(必填)
}

export type TradeOrderResponse = CreateTradeOrderRequest & {
    tradeVoided?: boolean;    //关联的已确认交易已作废(非必填)

    id: string;    //申请编号(必填)

    status: 'pending' | 'confirmed' | 'awaiting_settlement' | 'settled' | 'cancelled';    //申请状态(必填)

    tradeId?: string;    //确认后关联的交易编号(非必填)

    cashAmount?: number;    //确认后的实际收付金额(非必填)
}
