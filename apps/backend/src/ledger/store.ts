import type { AlertRuleStore } from './alert-rule-store.js'
import type { AlertStateStore } from './alert-state-store.js'
import type { AlertNotificationStore } from './alert-notification-store.js'
import type { Allocation, Portfolio } from '../funds/portfolio.js'
import type {
    CreateTradeRequest,
    ConfirmTradeOrderRequest,
    CreateTradeOrderRequest,
    TradeOrderResponse
} from '@fundmanager/contracts'
import type { TradeRevision } from '@fundmanager/contracts'
import type { IntradayEstimate, Quote, Trade } from './types.js'
import type { IndustryReport, OverlapView, PortfolioAllocation, StockReport } from '@fundmanager/contracts'

/** 重叠分析所需的本地基金目录和披露。 */
export interface OverlapReport {
    fundName: string | null;    //目录中的基金名称(必填，可为空)

    fundType: string | null;    //目录中的基金类型(必填，可为空)

    report: StockReport | null;    //按范围选中的原始持仓报告(必填，可为空)

    allocation: Pick<PortfolioAllocation, 'reportDate' | 'stock' | 'depositaryReceipts'> | null;    //最近资产配置(必填，可为空)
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
    /** 列出有交易记录的账本，供公共行情任务汇总需求。 */
    listTradingLedgerIds(): string[]

    getMonitoringFunds(): { held: string[]; intraday: string[]; daily: string[] }

    getNavOnDate(fundCode: string, date: string): Quote | null

    marketTransaction<T>(write: () => T): T

    alerts: AlertRuleStore;    //按账本隔离的预警设置(必填)

    alertStates: AlertStateStore;    //规则的持久化触线及冷却状态(必填)

    notifications: AlertNotificationStore;    //触发快照与已读记录(必填)

    getPortfolio(fundCode: string): Portfolio

    getAllocation(fundCode: string): Allocation | null

    /** 批量读取行业和重叠分析所需的目录、持仓和最近资产配置。 */
    getOverlapReports(fundCodes: string[], view: OverlapView): Map<string, OverlapReport>

    savePortfolio(fundCode: string, data: Portfolio): void

    /** 传入基金代码时只查该基金，包含作废记录。 */
    listTrades(userId: string, fundCode?: string): Trade[]

    /** 按当前账本和交易编号读取修正前的记录。 */
    getTrade(userId: string, id: string): Trade | undefined

    /** 按版本修正或作废交易，并检查账本中的后续交易。 */
    reviseTrade(userId: string, id: string, version: number, input: CreateTradeRequest | null): Trade

    /** 查询指定交易的修正历史。 */
    listTradeRevisions(userId: string, id: string): TradeRevision[]

    /** 在事务中创建交易并校验可用份额。 */
    createTrade(userId: string, input: CreateTradeRequest, idempotencyKey?: string): TradeCreationResult

    /** 创建待确认交易申请并在事务中预留赎回份额。 */
    createTradeOrder(
        userId: string,
        input: CreateTradeOrderRequest,
        idempotencyKey?: string
    ): { order: TradeOrderResponse; duplicate: boolean }

    /** 按用户和基金查询交易申请。 */
    listTradeOrders(userId: string, fundCode?: string): TradeOrderResponse[]

    /** 确认、撤销或标记赎回到账，并与交易写入保持原子性。 */
    updateTradeOrder(
        userId: string,
        id: string,
        action: 'confirm' | 'cancel' | 'settle',
        input?: ConfirmTradeOrderRequest
    ): TradeOrderResponse

    /** 查询各基金尚未确认的赎回份额。 */
    getFrozenShares(userId: string): Map<string, number>

    /** 查询用户账本和相关确认净值。 */
    getLedgerData(userId: string): LedgerData

    /** 查询单只基金的用户交易和确认净值。 */
    getFundData(userId: string, fundCode: string): LedgerData

    /** 保存同一净值日期的最新确认值，返回本次是否写入。 */
    saveConfirmedNav(fundCode: string, quote: Quote): boolean

    /** 按日期升序读取确认净值，传入数量时只取最近几条。 */
    getNavHistory(fundCode: string, startDate: string, limit?: number): Quote[]

    /** 在同一事务中补齐或修正一只基金的历史净值。 */
    saveNavHistory(fundCode: string, quotes: Quote[]): void

    /** 同一估算时间重复采集时保留该时点的最新数据。 */
    saveIntradayEstimate(estimate: IntradayEstimate): void

    /** 只读取指定交易日内时间最新的估算，为无数据时返回 null。 */
    getLatestIntradayEstimate(fundCode: string, tradeDate: string): IntradayEstimate | null

    /** 读取最近一次保存的估值，供休市和缺数时回看。 */
    getLastEstimate(fundCode: string): IntradayEstimate | null

    /** 读取指定交易日内已采集的全部估值，按上游时间升序排列。 */
    listIntradayEstimates(fundCode: string, tradeDate: string): IntradayEstimate[]

    /** 按日期升序返回该基金实际保存过估值的日期。 */
    listIntradayDates(fundCode: string): string[]

    /** 查询指定基金已保存的最新行业披露报告。 */
    getIndustryReport(fundCode: string): IndustryReport | null

    /** 保存指定基金一个报告期的行业权重，保留其他报告期供历史分析。 */
    saveIndustryReport(report: IndustryReport): void
}

/** 表示用户账本中没有指定交易。 */
export class TradeNotFoundError extends Error {
    /** 创建交易不存在错误。 */
    constructor() {
        super('交易记录不存在')
        this.name = 'TradeNotFoundError'
    }
}

/** 表示交易版本冲突或修正违反账本限制。 */
export class TradeConflictError extends Error {
    /** 创建交易修正冲突错误。 */
    constructor(message = '交易记录已发生变化，请刷新后重试') {
        super(message)
        this.name = 'TradeConflictError'
    }
}

/** 表示卖出份额超过交易日期可用份额。 */
export class InsufficientSharesError extends Error {
    /** 创建份额不足错误。 */
    constructor() {
        super('卖出份额超过交易日期可用份额')
        this.name = 'InsufficientSharesError'
    }
}

/** 表示分红日期前没有可追溯的申购记录。 */
export class DividendPurchaseNotFoundError extends Error {
    /** 创建缺少历史申购记录错误。 */
    constructor() {
        super('分红日期前没有已记录的申购交易')
        this.name = 'DividendPurchaseNotFoundError'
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

/** 表示交易申请状态冲突或确认信息与原结果不同。 */
export class TradeOrderConflictError extends Error {
    /** 创建交易申请冲突错误。 */
    constructor(message = '交易申请状态不允许此操作') {
        super(message)
        this.name = 'TradeOrderConflictError'
    }
}

/** 表示当前账本中不存在该交易申请。 */
export class TradeOrderNotFoundError extends Error {
    /** 创建交易申请不存在错误。 */
    constructor() {
        super('交易申请不存在')
        this.name = 'TradeOrderNotFoundError'
    }
}
