import { createAlertRuleStore } from './alert-rule-store.js'
import { createAlertStateStore } from './alert-state-store.js'
import { createAlertNotificationStore } from './alert-notification-store.js'
import { readAllocation, readOverlapReports, readPortfolio, writePortfolio } from './portfolio-store.js'
import type {
    ConfirmTradeOrderRequest,
    CreateTradeOrderRequest,
    CreateTradeRequest,
    TradeOrderResponse,
    TradeResponse,
    TradeRevision
} from '@fundmanager/contracts'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { calculatePosition, cashAmountInCents } from './calculations.js'
import { toTradeResponse } from './http.js'
import type { IntradayEstimate, Quote, Trade } from './types.js'
import {
    IdempotencyConflictError,
    DividendPurchaseNotFoundError,
    InsufficientSharesError,
    TradeOrderConflictError,
    TradeOrderNotFoundError,
    TradeConflictError,
    TradeNotFoundError,
    type LedgerStore,
    type TradeCreationResult
} from './store.js'

type TradeRow = {
    id: string;    //交易编号(必填)

    user_id: string;    //账本用户编号(必填)

    fund_code: string;    //基金代码(必填)

    fund_name: string;    //基金名称(必填)

    trade_type: Trade['type'];    //交易类型(必填)

    trade_date: string;    //交易日期(必填)

    shares: number | null;    //交易份额，现金分红为空(可为空)

    nav: number | null;    //申赎成交净值，分红为空(可为空)

    fee: number | null;    //申赎手续费，分红为空(可为空)

    dividend_amount: number | null;    //分红金额，申赎为空(可为空)

    created_at: string;    //记录创建时间(必填)

    voided: number;    //是否已作废(必填)

    version: number;    //交易修订版本(必填)
}

type TradeRevisionRow = {
    before_json: string;    //修正前交易快照(必填)

    after_json: string;    //修正后交易快照(必填)

    action: TradeRevision['action'];    //修正操作(必填)

    created_at: string;    //修正时间(必填)
}

type QuoteRow = {
    fund_code: string;    //基金代码(必填)

    nav: number;    //单位净值(必填)

    nav_date: string;    //净值日期(必填)
}

type TradeOrderRow = {
    id: string;    //申请编号(必填)

    fund_code: string;    //基金代码(必填)

    fund_name: string;    //基金名称(必填)

    order_type: 'buy' | 'sell';    //申请类型(必填)

    order_date: string;    //申请日期(必填)

    expected_date: string | null;    //预计确认日期(可为空)

    amount: number | null;    //申购金额(赎回时为空)

    shares: number | null;    //赎回份额(申购时为空)

    status: TradeOrderResponse['status'];    //申请状态(必填)

    trade_id: string | null;    //关联交易编号(未确认时为空)

    trade_date: string | null;    //实际确认日(未确认时为空)

    trade_shares: number | null;    //成交份额(未确认时为空)

    nav: number | null;    //成交净值(未确认时为空)

    fee: number | null;    //实际手续费(未确认时为空)

    trade_voided: number | null;    //关联交易是否作废(非必填)
}

const orderQuery = `
    SELECT o.*, t.trade_date, t.shares AS trade_shares, t.nav, t.fee, t.voided AS trade_voided
    FROM trade_orders o LEFT JOIN trades t ON t.id = o.trade_id AND t.user_id = o.user_id
    WHERE o.user_id = ?
`

/**
 * 创建基于 SQLite 的账本存储实现。
 *
 * @remarks 交易写入通过 IMMEDIATE 事务串行化，防止并发卖出超过可用份额。
 * @param database 已打开并完成迁移的 SQLite 数据库
 * @returns 账本存储接口
 */
export function createSqliteLedgerStore(database: DatabaseSync): LedgerStore {
    const saveNav = database.prepare(`
        INSERT INTO fund_navs (fund_code, nav_date, unit_nav)
        VALUES (?, ?, ?)
        ON CONFLICT (fund_code, nav_date) DO UPDATE SET unit_nav = excluded.unit_nav
        WHERE fund_navs.unit_nav <> excluded.unit_nav
    `)
    const alertStates = createAlertStateStore(database)
    return {
        alerts: createAlertRuleStore(database, (write) => inTransaction(database, write), alertStates),

        alertStates,

        notifications: createAlertNotificationStore(database),

        marketTransaction: (write) => inTransaction(database, write),

        getMonitoringFunds() {
            // 先按账本判断剩余份额，再合并公共行情请求。分红再投增加份额，现金分红不改变份额。
            const positions = database.prepare(`
                SELECT DISTINCT fund_code FROM trades
                WHERE voided = 0 AND shares IS NOT NULL
                GROUP BY user_id, fund_code
                HAVING SUM(CASE WHEN trade_type = 'sell' THEN -1 ELSE 1 END * ROUND(shares * 1000000)) > 0
            `).all()
            const rules = database.prepare(`
                SELECT fund_code, MAX(condition IN ('dailyDrop', 'dailyRise')) AS daily
                FROM alert_rules WHERE enabled = 1 AND condition <> 'holdingLoss' GROUP BY fund_code
            `).all()
            return {
                held: positions.map((row) => String(row.fund_code)).filter((code) => /^\d{6}$/.test(code)),
                intraday: rules.map((row) => String(row.fund_code)),
                daily: rules.filter((row) => row.daily).map((row) => String(row.fund_code))
            }
        },

        getNavOnDate(fundCode, date) {
            const row = database.prepare(`
                SELECT nav_date, unit_nav AS nav, 0 AS priority FROM fund_navs WHERE fund_code = ? AND nav_date = ?
                UNION ALL
                SELECT nav_date, unit_nav AS nav, 1 AS priority FROM fund_latest_quotes WHERE fund_code = ? AND nav_date = ?
                ORDER BY priority LIMIT 1
            `).get(fundCode, date, fundCode, date) as QuoteRow | undefined
            return row ? { navDate: row.nav_date, nav: row.nav, source: 'confirmed' } : null
        },

        listTrades(userId, fundCode) {
            return readTrades(database, userId, fundCode, true)
        },

        getTrade(userId, id) {
            return readTrade(database, userId, id)
        },

        reviseTrade(userId, id, version, input) {
            return inTransaction(database, () => reviseTrade(database, userId, id, version, input))
        },

        listTradeRevisions(userId, id) {
            return listTradeRevisions(database, userId, id)
        },

        createTrade(userId, input, idempotencyKey) {
            return inTransaction(database, () => insertTrade(database, userId, input, idempotencyKey))
        },

        createTradeOrder(userId, input, idempotencyKey) {
            return inTransaction(database, () => insertTradeOrder(database, userId, input, idempotencyKey))
        },

        listTradeOrders(userId, fundCode) {
            return readTradeOrders(database, userId, fundCode)
        },

        updateTradeOrder(userId, id, action, input) {
            return inTransaction(database, () => changeTradeOrder(database, userId, id, action, input))
        },

        getFrozenShares(userId) {
            return readFrozenShares(database, userId)
        },

        getLedgerData(userId) {
            const trades = readTrades(database, userId).reverse()
            return { trades, quotes: readQuotes(database, trades.map((trade) => trade.fundCode)) }
        },

        getFundData(userId, fundCode) {
            const trades = readTrades(database, userId, fundCode, true)
            return { trades, quotes: readQuotes(database, [fundCode]) }
        },

        saveConfirmedNav(fundCode, quote) {
            const result = saveNav.run(fundCode, quote.navDate, quote.nav)
            return Number(result.changes) > 0
        },

        getNavHistory(fundCode, startDate, limit = -1) {
            const rows = database.prepare(`
                SELECT nav_date, unit_nav AS nav FROM fund_navs
                WHERE fund_code = ? AND nav_date >= ? ORDER BY nav_date DESC LIMIT ?
            `).all(fundCode, startDate, limit) as QuoteRow[]
            return rows.reverse().map((row) => ({ nav: row.nav, navDate: row.nav_date, source: 'confirmed' }))
        },

        saveNavHistory(fundCode, quotes) {
            inTransaction(database, () => {
                for (const quote of quotes) saveNav.run(fundCode, quote.navDate, quote.nav)
            })
        },

        saveIntradayEstimate(estimate) {
            database.prepare(`
                INSERT INTO fund_intraday_estimates (fund_code, trade_date, estimated_at, unit_nav, change_percent)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (fund_code, trade_date, estimated_at) DO UPDATE
                SET unit_nav = excluded.unit_nav, change_percent = excluded.change_percent
                WHERE fund_intraday_estimates.unit_nav <> excluded.unit_nav
                   OR fund_intraday_estimates.change_percent <> excluded.change_percent
            `).run(estimate.fundCode, estimate.tradeDate, estimate.estimatedAt, estimate.nav, estimate.changePercent)
        },

        getLatestIntradayEstimate(fundCode, tradeDate) {
            const result = database.prepare(`
                SELECT fund_code AS fundCode, trade_date AS tradeDate, estimated_at AS estimatedAt,
                       unit_nav AS nav, change_percent AS changePercent
                FROM fund_intraday_estimates
                WHERE fund_code = ? AND trade_date = ?
                ORDER BY estimated_at DESC LIMIT 1
            `).get(fundCode, tradeDate) as IntradayEstimate | undefined
            return result ?? null
        },

        getLastEstimate(fundCode) {
            const result = database.prepare(`
                SELECT fund_code AS fundCode, trade_date AS tradeDate, estimated_at AS estimatedAt,
                       unit_nav AS nav, change_percent AS changePercent
                FROM fund_intraday_estimates
                WHERE fund_code = ?
                ORDER BY trade_date DESC, estimated_at DESC LIMIT 1
            `).get(fundCode) as IntradayEstimate | undefined
            return result ?? null
        },

        listIntradayEstimates(fundCode, tradeDate) {
            return database.prepare(`
                SELECT fund_code AS fundCode, trade_date AS tradeDate, estimated_at AS estimatedAt,
                       unit_nav AS nav, change_percent AS changePercent
                FROM fund_intraday_estimates
                WHERE fund_code = ? AND trade_date = ?
                ORDER BY estimated_at ASC
            `).all(fundCode, tradeDate) as unknown as IntradayEstimate[]
        },

        listIntradayDates(fundCode) {
            const dates = database.prepare(`
                SELECT DISTINCT trade_date FROM fund_intraday_estimates WHERE fund_code = ? ORDER BY trade_date
            `).all(fundCode)
            return dates.map((row) => String(row.trade_date))
        },

        getAllocation: (code) => readAllocation(database, code),

        getPortfolio: (code) => readPortfolio(database, code),

        getOverlapReports: (codes, view) => readOverlapReports(database, codes, view),

        savePortfolio(code, data) {
            inTransaction(database, () => writePortfolio(database, code, data))
        },

        getIndustryReport(fundCode) {
            const report = database.prepare(`
                SELECT report_date FROM fund_industry_allocations
                WHERE fund_code = ? ORDER BY report_date DESC LIMIT 1
            `).get(fundCode) as { report_date: string } | undefined
            if (!report) return null

            const rows = database.prepare(`
                SELECT industry_name AS name, weight FROM fund_industry_allocations
                WHERE fund_code = ? AND report_date = ? ORDER BY weight DESC, industry_name
            `).all(fundCode, report.report_date) as Array<{ name: string; weight: number }>
            return { fundCode, reportDate: report.report_date, industries: rows }
        },

        saveIndustryReport(report) {
            inTransaction(database, () => {
                database.prepare(`
                    DELETE FROM fund_industry_allocations WHERE fund_code = ? AND report_date = ?
                `).run(report.fundCode, report.reportDate)
                const saveIndustry = database.prepare(`
                    INSERT INTO fund_industry_allocations (fund_code, report_date, industry_name, weight)
                    VALUES (?, ?, ?, ?)
                `)
                for (const industry of report.industries) {
                    saveIndustry.run(report.fundCode, report.reportDate, industry.name, industry.weight)
                }
            })
        }
    }
}

// 申请确认与直接记账共用写事务，内部写交易时不再开启嵌套事务。
function inTransaction<T>(database: DatabaseSync, write: () => T): T {
    database.exec('BEGIN IMMEDIATE')
    try {
        const result = write()
        database.exec('COMMIT')
        return result
    } catch (error) {
        database.exec('ROLLBACK')
        throw error
    }
}

// 在即时事务中检查幂等键、校验份额并保存交易。
function insertTrade(
    database: DatabaseSync,
    userId: string,
    input: CreateTradeRequest,
    idempotencyKey?: string,
    excludedOrderId?: string
): TradeCreationResult {
    database.prepare('INSERT INTO ledger_accounts (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING')
        .run(userId)

    if (idempotencyKey) {
        const existing = database.prepare(
            'SELECT * FROM trades WHERE user_id = ? AND idempotency_key = ?'
        ).get(userId, idempotencyKey) as TradeRow | undefined

        if (existing) {
            const trade = toTrade(existing)

            if (!sameTradeInput(originalTrade(database, userId, trade.id) ?? trade, input)) {
                throw new IdempotencyConflictError()
            }

            return { trade, duplicate: true }
        }
    }

    const existingTrades = readTrades(database, userId, input.fundCode)
    if (input.type === 'cash_dividend' || input.type === 'dividend_reinvestment') {
        const hasRecordedPurchase = existingTrades.some((existing) => (
            existing.type === 'buy' && existing.date <= input.date
        ))
        if (!hasRecordedPurchase) {
            throw new DividendPurchaseNotFoundError()
        }
    }

    const common = {
        id: randomUUID(),
        userId,
        fundCode: input.fundCode,
        fundName: input.fundName,
        date: input.date,
        createdAt: new Date().toISOString()
    }
    const trade: Trade = input.type === 'cash_dividend'
        ? { ...common, type: input.type, dividendAmount: input.dividendAmount }
        : input.type === 'dividend_reinvestment'
            ? { ...common, type: input.type, shares: input.shares, dividendAmount: input.dividendAmount }
            : { ...common, type: input.type, shares: input.shares, nav: input.nav, fee: input.fee }

    let position
    try {
        position = calculatePosition([...existingTrades, trade], null)
    } catch (error) {
        if (input.type === 'sell' && error instanceof Error) {
            throw new InsufficientSharesError()
        }

        throw error
    }

    if (input.type === 'sell') {
        const frozen = readFrozenShares(database, userId, excludedOrderId).get(input.fundCode) ?? 0
        if (position.shares < frozen) throw new InsufficientSharesError()
    }

    database.prepare(`
        INSERT INTO trades (
            id, user_id, fund_code, fund_name, trade_type, trade_date,
            shares, nav, fee, dividend_amount, idempotency_key, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        trade.id,
        trade.userId,
        trade.fundCode,
        trade.fundName,
        trade.type,
        trade.date,
        trade.shares ?? null,
        trade.nav ?? null,
        trade.fee ?? null,
        trade.dividendAmount ?? null,
        idempotencyKey ?? null,
        trade.createdAt
    )

    return { trade, duplicate: false }
}

// 按账本和基金范围读取交易，并按交易日期和插入顺序排序。
function readTrades(
    database: DatabaseSync,
    userId: string,
    fundCode?: string,
    includeVoided = false
): Trade[] {
    const activeOnly = includeVoided ? '' : ' AND voided = 0'
    const rows = fundCode
        ? database.prepare(`
            SELECT * FROM trades
            WHERE user_id = ? AND fund_code = ?${activeOnly}
            ORDER BY trade_date ASC, rowid ASC
        `).all(userId, fundCode) as TradeRow[]
        : database.prepare(`
            SELECT * FROM trades
            WHERE user_id = ?${activeOnly}
            ORDER BY trade_date DESC, rowid DESC
        `).all(userId) as TradeRow[]

    return rows.map(toTrade)
}

// 为账本涉及的基金读取各自最近确认净值。
function readQuotes(database: DatabaseSync, fundCodes: string[]): Map<string, Quote> {
    const uniqueCodes = [...new Set(fundCodes)]
    const quotes = new Map<string, Quote>()

    if (uniqueCodes.length === 0) {
        return quotes
    }

    const placeholders = uniqueCodes.map(() => '?').join(', ')
    const rows = database.prepare(`
        SELECT n.fund_code, n.unit_nav AS nav, n.nav_date
        FROM fund_navs AS n
        WHERE n.fund_code IN (${placeholders})
          AND n.nav_date = (
              SELECT MAX(latest.nav_date)
              FROM fund_navs AS latest
              WHERE latest.fund_code = n.fund_code
          )
    `).all(...uniqueCodes) as QuoteRow[]

    for (const row of rows) {
        quotes.set(row.fund_code, {
            nav: row.nav,
            navDate: row.nav_date,
            source: 'confirmed'
        })
    }

    return quotes
}

// 将 SQLite 行映射为账本交易类型。
function toTrade(row: TradeRow): Trade {
    const common = {
        id: row.id,
        userId: row.user_id,
        fundCode: row.fund_code,
        fundName: row.fund_name,
        date: row.trade_date,
        createdAt: row.created_at,
        voided: Boolean(row.voided),
        version: row.version
    }

    switch (row.trade_type) {
        case 'cash_dividend':
            return {
                ...common,
                type: row.trade_type,
                dividendAmount: row.dividend_amount as number
            }
        case 'dividend_reinvestment':
            return {
                ...common,
                type: row.trade_type,
                shares: row.shares as number,
                dividendAmount: row.dividend_amount as number
            }
        case 'buy':
        case 'sell':
            return {
                ...common,
                type: row.trade_type,
                shares: row.shares as number,
                nav: row.nav as number,
                fee: row.fee as number
            }
    }
}

// 初次提交后即使发生修正，幂等重试仍以原始请求为准。
function originalTrade(database: DatabaseSync, userId: string, id: string): TradeResponse | undefined {
    const row = database.prepare(`
        SELECT before_json FROM trade_revisions WHERE user_id = ? AND trade_id = ? ORDER BY rowid LIMIT 1
    `).get(userId, id) as { before_json: string } | undefined
    return row ? JSON.parse(row.before_json) as TradeResponse : undefined
}

// 比较幂等重放的交易字段是否一致。
function sameTradeInput(trade: CreateTradeRequest, input: CreateTradeRequest): boolean {
    return trade.fundCode === input.fundCode
        && trade.fundName === input.fundName
        && trade.type === input.type
        && trade.date === input.date
        && trade.shares === input.shares
        && trade.nav === input.nav
        && trade.fee === input.fee
        && trade.dividendAmount === input.dividendAmount
}

// 仅在当前账本中按编号查找交易，已作废的记录仍可追溯。
function readTrade(database: DatabaseSync, userId: string, id: string): Trade | undefined {
    const row = database.prepare('SELECT * FROM trades WHERE id = ? AND user_id = ?')
        .get(id, userId) as TradeRow | undefined
    return row ? toTrade(row) : undefined
}

// 在写事务内再次核对版本，防止并发编辑覆盖已保存的修正。
function reviseTrade(
    database: DatabaseSync,
    userId: string,
    id: string,
    expectedVersion: number,
    input: CreateTradeRequest | null
): Trade {
    const current = readTrade(database, userId, id)
    if (!current) throw new TradeNotFoundError()
    if (current.version !== expectedVersion) throw new TradeConflictError()
    if (current.voided) throw new TradeConflictError('交易已作废')

    let after: Trade
    if (input === null) {
        after = { ...current, voided: true, version: expectedVersion + 1 }
    } else {
        if (input.fundCode !== current.fundCode || input.type !== current.type) {
            throw new TradeConflictError('修正不能更改基金或交易类型')
        }
        const order = database.prepare(
            'SELECT order_date FROM trade_orders WHERE trade_id = ? AND user_id = ?'
        ).get(id, userId) as { order_date: string } | undefined
        if (order && input.date < order.order_date) {
            throw new TradeConflictError('确认日期不能早于交易申请日期')
        }
        if (sameTradeInput(current, input)) return current
        after = { ...current, ...input, voided: false, version: expectedVersion + 1 } as Trade
    }

    const currentTrades = readTrades(database, userId, current.fundCode)
    const revisedTrades = currentTrades.flatMap((trade) => {
        if (trade.id !== id) return [trade]
        return after.voided ? [] : [after]
    })
    validateRevisedTrades(database, userId, revisedTrades, current.fundCode)

    const createdAt = new Date().toISOString()
    const action: TradeRevision['action'] = after.voided ? 'void' : 'edit'
    database.prepare(`
        INSERT INTO trade_revisions (id, user_id, trade_id, action, before_json, after_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
        randomUUID(),
        userId,
        id,
        action,
        JSON.stringify(toTradeResponse(current)),
        JSON.stringify(toTradeResponse(after)),
        createdAt
    )

    database.prepare(
        'UPDATE trades SET fund_name = $fundName, trade_date = $date, shares = $shares, nav = $nav, ' +
        'fee = $fee, dividend_amount = $dividendAmount, voided = $voided, version = $version ' +
        'WHERE id = $id AND user_id = $userId'
    ).run({
        $fundName: after.fundName,
        $date: after.date,
        $shares: after.shares ?? null,
        $nav: after.nav ?? null,
        $fee: after.fee ?? null,
        $dividendAmount: after.dividendAmount ?? null,
        $voided: after.voided ? 1 : 0,
        $version: after.version!,
        $id: id,
        $userId: userId
    })

    return after
}

// 校验修订后的交易序列、分红依据和赎回冻结份额。
function validateRevisedTrades(
    database: DatabaseSync,
    userId: string,
    trades: Trade[],
    fundCode: string
): void {
    const chronological = [...trades].sort((left, right) => left.date.localeCompare(right.date)
        || left.createdAt.localeCompare(right.createdAt))
    let hasPurchase = false
    for (const trade of chronological) {
        if (trade.type === 'buy') hasPurchase = true
        if ((trade.type === 'cash_dividend' || trade.type === 'dividend_reinvestment') && !hasPurchase) {
            throw new TradeConflictError('修正后分红日期前没有已记录的申购交易')
        }
    }
    if (!chronological.length) {
        if ((readFrozenShares(database, userId).get(fundCode) ?? 0) > 0) {
            throw new TradeConflictError('修正后持仓不足以覆盖待确认赎回份额')
        }
        return
    }
    let position
    try {
        position = calculatePosition(chronological, null)
    } catch {
        throw new TradeConflictError('修正会导致后续赎回份额超过可用份额')
    }
    const frozen = readFrozenShares(database, userId).get(fundCode) ?? 0
    if (position.shares < frozen) throw new TradeConflictError('修正后持仓不足以覆盖待确认赎回份额')
}

// 查询当前账本中指定交易的修订快照。
function listTradeRevisions(
    database: DatabaseSync,
    userId: string,
    id: string
): TradeRevision[] {
    const exists = database.prepare('SELECT 1 FROM trades WHERE id = ? AND user_id = ?').get(id, userId)
    if (!exists) throw new TradeNotFoundError()
    const rows = database.prepare(`
        SELECT before_json, after_json, action, created_at
        FROM trade_revisions WHERE trade_id = ? AND user_id = ?
        ORDER BY created_at ASC, rowid ASC
    `).all(id, userId) as TradeRevisionRow[]
    return rows.map((row) => ({
        before: JSON.parse(row.before_json) as TradeResponse,
        after: JSON.parse(row.after_json) as TradeResponse,
        action: row.action,
        createdAt: row.created_at
    }))
}

// 在事务中创建申请，并校验待确认赎回的可用份额。
function insertTradeOrder(
    database: DatabaseSync,
    userId: string,
    input: CreateTradeOrderRequest,
    idempotencyKey?: string
): { order: TradeOrderResponse; duplicate: boolean } {
    database.prepare('INSERT INTO ledger_accounts (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING')
        .run(userId)
    if (idempotencyKey) {
        const existing = database.prepare(
            orderQuery + ' AND o.idempotency_key = ?'
        ).get(userId, idempotencyKey) as TradeOrderRow | undefined
        if (existing) {
            const order = toTradeOrder(existing)
            if (!sameOrderInput(order, input)) throw new IdempotencyConflictError()
            return { order, duplicate: true }
        }
    }

    if (input.type === 'sell' && input.shares > availableShares(database, userId, input.fundCode)) {
        throw new InsufficientSharesError()
    }
    const id = randomUUID()
    database.prepare(
        'INSERT INTO trade_orders (id, user_id, fund_code, fund_name, order_type, order_date, ' +
        'expected_date, amount, shares, status, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
        id,
        userId,
        input.fundCode,
        input.fundName,
        input.type,
        input.date,
        input.expectedDate ?? null,
        input.type === 'buy' ? input.amount : null,
        input.type === 'sell' ? input.shares : null,
        'pending',
        idempotencyKey ?? null
    )
    return { order: { ...input, id, status: 'pending' }, duplicate: false }
}

// 更新申请状态，交易确认和已确认交易在同一事务中写入。
function changeTradeOrder(
    database: DatabaseSync,
    userId: string,
    id: string,
    action: 'confirm' | 'cancel' | 'settle',
    input?: ConfirmTradeOrderRequest
): TradeOrderResponse {
    const row = database.prepare(orderQuery + ' AND o.id = ?').get(userId, id) as TradeOrderRow | undefined
    if (!row) throw new TradeOrderNotFoundError()
    const current = toTradeOrder(row)
    if (current.tradeVoided) throw new TradeOrderConflictError('关联交易已作废，不能再操作该申请')

    if (action === 'cancel') {
        if (current.status === 'cancelled') {
            return current
        }
        if (current.status !== 'pending') throw new TradeOrderConflictError()
        database.prepare("UPDATE trade_orders SET status = 'cancelled' WHERE id = ? AND user_id = ?")
            .run(id, userId)
    } else if (action === 'settle') {
        if (current.status === 'settled') {
            return current
        }
        if (current.status !== 'awaiting_settlement') throw new TradeOrderConflictError()
        database.prepare("UPDATE trade_orders SET status = 'settled' WHERE id = ? AND user_id = ?")
            .run(id, userId)
    } else {
        if (!input) throw new TradeOrderConflictError('确认交易需要成交日期、单位净值和手续费')
        if (current.status !== 'pending') {
            if (row.trade_id && sameConfirmation(row, input, originalTrade(database, userId, row.trade_id))) {
                return current
            }
            throw new TradeOrderConflictError('交易申请已处理，不能重复使用不同的确认信息')
        }
        if (input.date < current.date) throw new TradeOrderConflictError('实际确认日期不能早于申请日期')
        if (current.type === 'buy' && input.shares === undefined) {
            throw new TradeOrderConflictError('确认申购需要填写平台确认份额')
        }
        if (current.type === 'sell' && input.shares !== undefined) {
            throw new TradeOrderConflictError('确认赎回份额沿用申请份额')
        }

        const tradeInput: CreateTradeRequest = {
            fundCode: current.fundCode,
            fundName: current.fundName,
            type: current.type,
            date: input.date,
            shares: current.type === 'buy' ? input.shares! : current.shares,
            nav: input.nav,
            fee: input.fee
        }
        const created = insertTrade(database, userId, tradeInput, undefined, id)
        database.prepare('UPDATE trade_orders SET status = ?, trade_id = ? WHERE id = ? AND user_id = ?')
            .run(current.type === 'buy' ? 'confirmed' : 'awaiting_settlement', created.trade.id, id, userId)
    }

    const updated = database.prepare(orderQuery + ' AND o.id = ?').get(userId, id) as TradeOrderRow
    return toTradeOrder(updated)
}

// 查询用户交易申请，附带已确认交易的实际现金流。
function readTradeOrders(database: DatabaseSync, userId: string, fundCode?: string): TradeOrderResponse[] {
    const query = orderQuery + (fundCode ? ' AND o.fund_code = ?' : '') + ' ORDER BY o.order_date DESC, o.rowid DESC'
    const rows = database.prepare(query).all(userId, ...(fundCode ? [fundCode] : [])) as TradeOrderRow[]
    return rows.map(toTradeOrder)
}

// 查询当前仍冻结的赎回申请份额。
function readFrozenShares(database: DatabaseSync, userId: string, excludedOrderId?: string): Map<string, number> {
    const rows = database.prepare(
        "SELECT fund_code, SUM(ROUND(shares * 1000000)) / 1000000.0 AS shares FROM trade_orders " +
        "WHERE user_id = ? AND order_type = 'sell' AND status = 'pending' " +
        'AND (? IS NULL OR id <> ?) GROUP BY fund_code'
    ).all(userId, excludedOrderId ?? null, excludedOrderId ?? null) as Array<{
        fund_code: string
        shares: number
    }>
    return new Map(rows.map((row) => [row.fund_code, row.shares]))
}

// 计算持仓份额减去其他待确认赎回申请。
function availableShares(database: DatabaseSync, userId: string, fundCode: string): number {
    const trades = readTrades(database, userId, fundCode)
    if (!trades.length) return 0
    const position = calculatePosition(trades, null)
    const frozen = readFrozenShares(database, userId).get(fundCode) ?? 0
    return Number((position.shares - frozen).toFixed(6))
}

// 将数据库申请映射为共享 API 响应。
function toTradeOrder(row: TradeOrderRow): TradeOrderResponse {
    const cashAmount = row.trade_id ? Number(cashAmountInCents({
        fundCode: row.fund_code, fundName: row.fund_name, type: row.order_type, date: row.trade_date!,
        shares: row.trade_shares!, fee: row.fee!, nav: row.nav!
    })) / 100 : undefined
    const common = {
        id: row.id,
        fundCode: row.fund_code,
        fundName: row.fund_name,
        date: row.order_date,
        status: row.status,
        ...(row.expected_date ? { expectedDate: row.expected_date } : {}),
        ...(row.trade_id ? { tradeId: row.trade_id } : {}),
        ...(row.trade_id ? { tradeVoided: Boolean(row.trade_voided) } : {}),
        ...(cashAmount !== undefined ? { cashAmount } : {})
    }
    return row.order_type === 'buy'
        ? { ...common, type: 'buy', amount: row.amount as number }
        : { ...common, type: 'sell', shares: row.shares as number }
}

// 比较申请幂等重试内容。
function sameOrderInput(order: TradeOrderResponse, input: CreateTradeOrderRequest): boolean {
    return order.fundCode === input.fundCode
        && order.fundName === input.fundName
        && order.date === input.date
        && order.expectedDate === input.expectedDate
        && (input.type === 'buy'
            ? order.type === 'buy' && order.amount === input.amount
            : order.type === 'sell' && order.shares === input.shares)
}

// 比较确认请求是否与申请已保存的成交交易一致。
function sameConfirmation(row: TradeOrderRow, input: ConfirmTradeOrderRequest, original?: TradeResponse): boolean {
    return (original?.date ?? row.trade_date) === input.date
        && (row.order_type === 'buy' ? (original?.shares ?? row.trade_shares) === input.shares : input.shares === undefined)
        && (original?.nav ?? row.nav) === input.nav
        && (original?.fee ?? row.fee) === input.fee
}
