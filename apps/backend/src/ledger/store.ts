import type { Quote, Trade } from './types.js'

/** 新增交易所需字段。 */
export interface NewTrade {
    fundCode: string;    //基金代码(必填)

    fundName: string;    //基金名称(必填)

    type: 'buy' | 'sell';    //交易类型(必填)

    date: string;    //交易日期(必填)

    shares: number;    //交易份额(必填)

    nav: number;    //成交净值(必填)

    fee: number;    //手续费(必填)
}

/** 交易创建结果。 */
export interface TradeCreationResult {
    trade: Trade;    //已创建或已存在的交易(必填)

    duplicate: boolean;    //是否为幂等重放(必填)
}

/** 账本交易及对应基金的确认净值。 */
export interface LedgerData {
    trades: Trade[];    //交易记录(必填)

    quotes: Map<string, Quote>;    //基金代码到确认净值的映射(必填)
}

/** 账本数据存储接口。 */
export interface LedgerStore {
    /** 查询用户全部交易。 */
    listTrades(userId: string): Trade[]

    /** 在事务中创建交易并校验可用份额。 */
    createTrade(userId: string, input: NewTrade, idempotencyKey?: string): TradeCreationResult

    /** 查询用户账本和相关确认净值。 */
    getLedgerData(userId: string): LedgerData

    /** 查询单只基金的用户交易和确认净值。 */
    getFundData(userId: string, fundCode: string): LedgerData

    /** 保存同一净值日期的最新确认值，返回本次是否写入。 */
    saveConfirmedNav(fundCode: string, quote: Quote): boolean
}

/** 表示卖出份额超过交易日期可用份额。 */
export class InsufficientSharesError extends Error {
    /** 创建份额不足错误。 */
    constructor() {
        super('卖出份额超过交易日期可用份额')
        this.name = 'InsufficientSharesError'
    }
}

/** 表示幂等键已用于其他交易内容。 */
export class IdempotencyConflictError extends Error {
    /** 创建幂等键冲突错误。 */
    constructor() {
        super('Idempotency-Key 已用于不同的交易内容')
        this.name = 'IdempotencyConflictError'
    }
}
