import type { CreateTradeRequest } from '@fundmanager/contracts'
import type { IntradayEstimate, Quote, Trade } from './types.js'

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
    createTrade(userId: string, input: CreateTradeRequest, idempotencyKey?: string): TradeCreationResult

    /** 查询用户账本和相关确认净值。 */
    getLedgerData(userId: string): LedgerData

    /** 查询单只基金的用户交易和确认净值。 */
    getFundData(userId: string, fundCode: string): LedgerData

    /** 保存同一净值日期的最新确认值，返回本次是否写入。 */
    saveConfirmedNav(fundCode: string, quote: Quote): boolean

    /** 同一估算时间重复采集时保留该时点的最新数据。 */
    saveIntradayEstimate(estimate: IntradayEstimate): void

    /** 只读取指定交易日内时间最新的估算，为无数据时返回 null。 */
    getLatestIntradayEstimate(fundCode: string, tradeDate: string): IntradayEstimate | null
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
