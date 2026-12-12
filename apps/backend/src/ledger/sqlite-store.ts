import type { CreateTradeRequest } from '@fundmanager/contracts'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { calculatePosition } from './calculations.js'
import type { IntradayEstimate, Quote, Trade } from './types.js'
import {
    IdempotencyConflictError,
    InsufficientSharesError,
    type LedgerStore,
    type TradeCreationResult
} from './store.js'

type TradeRow = {
    id: string;    //交易编号(必填)

    user_id: string;    //账本用户编号(必填)

    fund_code: string;    //基金代码(必填)

    fund_name: string;    //基金名称(必填)

    trade_type: 'buy' | 'sell';    //交易类型(必填)

    trade_date: string;    //交易日期(必填)

    shares: number;    //交易份额(必填)

    nav: number;    //成交净值(必填)

    fee: number;    //手续费(必填)

    created_at: string;    //记录创建时间(必填)
}

type QuoteRow = {
    fund_code: string;    //基金代码(必填)

    nav: number;    //单位净值(必填)

    nav_date: string;    //净值日期(必填)
}

/**
 * 创建基于 SQLite 的账本存储实现。
 *
 * @remarks 交易写入通过 IMMEDIATE 事务串行化，防止并发卖出超过可用份额。
 * @param database 已打开并完成迁移的 SQLite 数据库
 * @returns 账本存储接口
 */
export function createSqliteLedgerStore(database: DatabaseSync): LedgerStore {
    return {
        listTrades(userId) {
            return readTrades(database, userId)
        },

        createTrade(userId, input, idempotencyKey) {
            return insertTrade(database, userId, input, idempotencyKey)
        },

        getLedgerData(userId) {
            const trades = readTrades(database, userId).reverse()
            return { trades, quotes: readQuotes(database, trades.map((trade) => trade.fundCode)) }
        },

        getFundData(userId, fundCode) {
            const trades = readTrades(database, userId, fundCode)
            return { trades, quotes: readQuotes(database, [fundCode]) }
        },

        saveConfirmedNav(fundCode, quote) {
            const result = database.prepare(`
                INSERT INTO fund_navs (fund_code, nav_date, unit_nav)
                VALUES (?, ?, ?)
                ON CONFLICT (fund_code, nav_date) DO UPDATE SET unit_nav = excluded.unit_nav
                WHERE fund_navs.unit_nav <> excluded.unit_nav
            `).run(fundCode, quote.navDate, quote.nav)
            return Number(result.changes) > 0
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
        }
    }
}

// 在即时事务中检查幂等键、校验份额并保存交易。
function insertTrade(
    database: DatabaseSync,
    userId: string,
    input: CreateTradeRequest,
    idempotencyKey?: string
): TradeCreationResult {
    database.exec('BEGIN IMMEDIATE')

    try {
        database.prepare('INSERT INTO ledger_accounts (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING')
            .run(userId)

        if (idempotencyKey) {
            const existing = database.prepare(
                'SELECT * FROM trades WHERE user_id = ? AND idempotency_key = ?'
            ).get(userId, idempotencyKey) as TradeRow | undefined

            if (existing) {
                const trade = toTrade(existing)

                if (!sameTradeInput(trade, input)) {
                    throw new IdempotencyConflictError()
                }

                database.exec('COMMIT')
                return { trade, duplicate: true }
            }
        }

        const existingTrades = readTrades(database, userId, input.fundCode)
        const trade: Trade = {
            id: randomUUID(),
            userId,
            fundCode: input.fundCode,
            fundName: input.fundName,
            type: input.type,
            date: input.date,
            shares: input.shares,
            nav: input.nav,
            fee: input.fee,
            createdAt: new Date().toISOString()
        }

        try {
            calculatePosition([...existingTrades, trade], null)
        } catch (error) {
            if (input.type === 'sell' && error instanceof Error) {
                throw new InsufficientSharesError()
            }

            throw error
        }

        database.prepare(`
            INSERT INTO trades (
                id, user_id, fund_code, fund_name, trade_type, trade_date,
                shares, nav, fee, idempotency_key, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            trade.id,
            trade.userId,
            trade.fundCode,
            trade.fundName,
            trade.type,
            trade.date,
            trade.shares,
            trade.nav,
            trade.fee,
            idempotencyKey ?? null,
            trade.createdAt
        )

        database.exec('COMMIT')
        return { trade, duplicate: false }
    } catch (error) {
        database.exec('ROLLBACK')
        throw error
    }
}

// 按账本和基金范围读取交易，并按交易日期和插入顺序排序。
function readTrades(database: DatabaseSync, userId: string, fundCode?: string): Trade[] {
    const rows = fundCode
        ? database.prepare(`
            SELECT * FROM trades
            WHERE user_id = ? AND fund_code = ?
            ORDER BY trade_date ASC, rowid ASC
        `).all(userId, fundCode) as TradeRow[]
        : database.prepare(`
            SELECT * FROM trades
            WHERE user_id = ?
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
    return {
        id: row.id,
        userId: row.user_id,
        fundCode: row.fund_code,
        fundName: row.fund_name,
        type: row.trade_type,
        date: row.trade_date,
        shares: row.shares,
        nav: row.nav,
        fee: row.fee,
        createdAt: row.created_at
    }
}

// 比较幂等重放的交易字段是否一致。
function sameTradeInput(trade: Trade, input: CreateTradeRequest): boolean {
    return trade.fundCode === input.fundCode
        && trade.fundName === input.fundName
        && trade.type === input.type
        && trade.date === input.date
        && trade.shares === input.shares
        && trade.nav === input.nav
        && trade.fee === input.fee
}
