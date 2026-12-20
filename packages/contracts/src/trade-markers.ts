/** 当前账本指定基金在走势图中的个人交易标记。 */
export interface TradeMarker {
    id: string    //交易编号(必填)

    date: string    //确认日期(必填)

    type: 'buy' | 'sell'    //申购或赎回(必填)

    nav: number    //确认单位净值(必填)

    shares: number    //确认份额(必填)

    fee: number    //手续费(必填)

    cashAmount: number    //实付或实收金额(必填)
}

/** 走势图个人交易标记查询结果。 */
export interface TradeMarkersResponse {
    fundCode: string    //基金代码(必填)

    items: TradeMarker[]    //当前账本已确认且未作废的申购赎回(必填)
}
