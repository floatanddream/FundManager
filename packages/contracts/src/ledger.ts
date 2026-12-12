export type TradeType = CreateTradeRequest['type']

export type NavSource = 'confirmed' | 'trade'

interface TradeInput {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //交易录入时的基金名称(必填)

    date: string;    //交易确认或现金分红到账日期，格式为 YYYY-MM-DD(必填)
}

interface BuyOrSellTradeInput extends TradeInput {
    type: 'buy' | 'sell';    //申购或赎回(必填)

    shares: number;    //确认份额(必填)

    nav: number;    //成交单位净值(必填)

    fee: number;    //手续费(必填)

    dividendAmount?: never;    //申赎不填写分红金额(非必填)
}

interface CashDividendInput extends TradeInput {
    type: 'cash_dividend';    //现金分红(必填)

    dividendAmount: number;    //扣费后的实际到账金额(必填)

    shares?: never;    //现金分红不填写份额(非必填)

    nav?: never;    //现金分红不填写成交净值(非必填)

    fee?: never;    //扣费已反映在实到账金额中(非必填)
}

interface DividendReinvestmentInput extends TradeInput {
    type: 'dividend_reinvestment';    //红利再投(必填)

    shares: number;    //平台确认的新增份额(必填)

    dividendAmount: number;    //实际转投金额(必填)

    nav?: never;    //再投按确认份额及金额记账(非必填)

    fee?: never;    //再投按实际转投金额记账(非必填)
}

export type CreateTradeRequest = BuyOrSellTradeInput | CashDividendInput | DividendReinvestmentInput

export type TradeResponse = CreateTradeRequest & {
    voided?: boolean;    //作废后保留账本记录，默认未作废(非必填)

    version?: number;    //修改版本，初始为 0(非必填)

    id: string;    //交易编号(必填)

    cashAmount: number;    //对外实付或实收金额，红利再投为零(必填)

    createdAt: string;    //记录创建时间(必填)
}

export type TradeListItem = TradeResponse & {
    displayFundName?: string;    //公共基金目录名称(非必填)
}

export interface ReconciliationRow {
    trade: TradeListItem;    //本次参与核算的有效交易(必填)

    shares: number;    //交易后的持有份额(必填)

    cost: number;    //交易后的剩余持仓成本(必填)
}

export interface TradeRevision {
    action: 'edit' | 'void';    //修正操作(必填)

    before: TradeResponse;    //修改前的交易快照(必填)

    after: TradeResponse;    //修改后的交易快照(必填)

    createdAt: string;    //修正时间(必填)
}

export interface TradeVersionRequest {
    version: number;    //用户查看交易时的版本(必填)
}

export type EditTradeRequest = TradeVersionRequest & Partial<CreateTradeRequest>

export interface PositionResponse {
    unitCost: number | null;    //每份剩余成本，清仓为空(必填)

    dailyProfit: number | null;    //最近确认净值日收益，缺少净值时为空(必填)

    profitDate: string | null;    //最近确认净值日期，无确认净值时为空(必填)

    availableShares: number;    //扣除待确认赎回后的可用份额(必填)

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
    dailyProfit: number | null;    //同日已更新持仓的收益合计，暂无数据时为空(必填)

    profitDate: string | null;    //持仓中最新的确认净值日期，暂无数据时为空(必填)

    updatedCount: number;    //参与当日汇总的持仓数量(必填)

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

export interface ProfitHistoryQuery {
    startDate?: string;    //首个展示日期，含当天(非必填)

    endDate?: string;    //最后展示日期，含当天(非必填)
}

export interface ProfitHistoryResponse {
    status: 'ready' | 'pending';    //历史净值完整或待补齐(必填)

    rows: ProfitHistoryRow[];    //按确认净值日升序排列(必填)
}

export interface ProfitHistoryRow {
    date: string;    //确认净值日(必填)

    nav: number;    //确认单位净值(必填)

    shares: number;    //日末持有份额(必填)

    cost: number;    //剩余持仓成本(必填)

    unitCost: number | null;    //每份持仓成本，清仓为空(必填)

    value: number;    //日末市值(必填)

    holdingProfit: number;    //持有盈亏(必填)

    realizedProfit: number;    //累计已实现盈亏(必填)

    totalProfit: number;    //累计盈亏(必填)

    dailyProfit: number | null;    //相邻净值日累计盈亏差额，净值缺失时为空(必填)

    buyAmount: number;    //期间申购实付(必填)

    sellAmount: number;    //期间赎回实收(必填)

    cashDividend: number;    //期间现金分红到账金额(必填)

    reinvestmentAmount: number;    //期间红利再投金额(必填)

    tradeIds: string[];    //自上一净值日后计入的有效交易编号(必填)
}

export interface PositionIntradayEstimate {
    tradeDate: string;    //北京时间交易日(必填)

    estimatedAt: string;    //上游估算时间，UTC ISO 字符串(必填)

    nav: number;    //预估单位净值(必填)

    changePercent: number;    //预估涨跌幅，1.5 表示 1.5%(必填)

    value: number;    //预估市值(必填)

    holdingProfit: number;    //按当前持仓成本计算的预估盈亏(必填)
}
