export type TradeType = 'buy' | 'sell'

export type NavSource = 'confirmed' | 'trade'

export interface CreateTradeRequest {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //交易录入时的基金名称(必填)

    type: TradeType;    //申购或赎回(必填)

    date: string;    //交易确认日期，格式为 YYYY-MM-DD(必填)

    shares: number;    //确认份额(必填)

    nav: number;    //成交单位净值(必填)

    fee: number;    //手续费(必填)
}

export interface TradeResponse extends CreateTradeRequest {
    id: string;    //交易编号(必填)

    cashAmount: number;    //含手续费的实付或实收金额(必填)

    createdAt: string;    //记录创建时间(必填)
}

export interface TradeListItem extends TradeResponse {
    displayFundName?: string;    //公共基金目录名称(非必填)
}

export interface PositionResponse {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //交易录入时的基金名称(必填)

    displayFundName?: string;    //公共基金目录名称(非必填)

    shares: number;    //剩余持有份额(必填)

    cost: number;    //剩余持有成本(必填)

    nav: number;    //用于估值的单位净值(必填)

    navDate: string;    //估值所用的净值或交易日期(必填)

    navSource: NavSource;    //确认净值或最近交易净值(必填)

    value: number;    //持仓市值(必填)

    holdingProfit: number;    //持有盈亏(必填)

    realizedProfit: number;    //累计已实现盈亏(必填)
}

export interface AssetSummaryResponse {
    positions: PositionResponse[];    //当前仍持有的基金(必填)

    totalValue: number;    //持仓总市值(必填)

    totalCost: number;    //当前持有总成本(必填)

    holdingProfit: number;    //持有盈亏(必填)

    realizedProfit: number;    //账本已实现盈亏，含已清仓基金(必填)
}

export interface PositionDetailResponse {
    position: PositionResponse;    //当前基金的持仓详情(必填)

    trades: TradeListItem[];    //当前账本的该基金交易记录(必填)

    intradayEstimate: PositionIntradayEstimate | null;    //今日最新预估，缺少预估或已有确认净值时为 null(必填)
}

export interface PositionIntradayEstimate {
    tradeDate: string;    //北京时间交易日(必填)

    estimatedAt: string;    //上游估算时间，UTC ISO 字符串(必填)

    nav: number;    //预估单位净值(必填)

    changePercent: number;    //预估涨跌幅，1.5 表示 1.5%(必填)

    value: number;    //预估市值(必填)

    holdingProfit: number;    //按当前持仓成本计算的预估盈亏(必填)
}
