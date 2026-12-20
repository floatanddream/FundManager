import type { DatabaseSync } from 'node:sqlite'
import type { IndexPoint } from './indices.js'
import type { BarSource, DailyBar, PublicEvents } from './history-collector.js'

/** 公共历史数据独立于用户交易与持仓净值。缺少公告缓存时返回 null，区别于已确认无公告。 */
export function createHistoryStore(database: DatabaseSync) {
    const save = database.prepare(`
        INSERT INTO fund_etf_daily (fund_code, trade_date, open_price, high_price, low_price, close_price, volume_lots, amount)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(fund_code, trade_date) DO UPDATE SET
            open_price = excluded.open_price, high_price = excluded.high_price,
            low_price = excluded.low_price, close_price = excluded.close_price,
            volume_lots = COALESCE(excluded.volume_lots, fund_etf_daily.volume_lots),
            amount = COALESCE(excluded.amount, fund_etf_daily.amount)
    `)
    return {
        indexPoints(code: string): IndexPoint[] {
            return database.prepare('SELECT trade_date AS date, close FROM market_indices WHERE index_code = ? ORDER BY trade_date')
                .all(code) as unknown as IndexPoint[]
        },

        saveIndexPoints(code: string, points: IndexPoint[]) {
            const statement = database.prepare(`
                INSERT INTO market_indices(index_code, trade_date, close) VALUES (?, ?, ?)
                ON CONFLICT(index_code, trade_date) DO UPDATE SET close = excluded.close WHERE close <> excluded.close
            `)
            database.exec('BEGIN IMMEDIATE')
            try {
                for (const point of points) statement.run(code, point.date, point.close)
                database.exec('COMMIT')
            } catch (error) {
                database.exec('ROLLBACK')
                throw error
            }
        },

        events(code: string): PublicEvents | null {
            const row = database.prepare('SELECT dividends, splits FROM fund_public_events WHERE fund_code = ?').get(code)
            return row ? { dividends: JSON.parse(String(row.dividends)), splits: JSON.parse(String(row.splits)) } : null
        },

        saveEvents(code: string, events: PublicEvents) {
            database.prepare(`
                INSERT INTO fund_public_events (fund_code, dividends, splits) VALUES (?, ?, ?)
                ON CONFLICT(fund_code) DO UPDATE SET dividends = excluded.dividends, splits = excluded.splits
            `).run(code, JSON.stringify(events.dividends), JSON.stringify(events.splits))
        },

        source(code: string): BarSource | null {
            const row = database.prepare('SELECT source FROM fund_etf_sources WHERE fund_code = ?').get(code)
            if (row) return row.source as BarSource
            // 旧版日线全部来自东方财富。
            return this.latestDay(code) ? 'eastmoney' : null
        },

        latestDay(code: string): string | null {
            const row = database.prepare('SELECT MAX(trade_date) AS day FROM fund_etf_daily WHERE fund_code = ?').get(code)
            return row?.day ? String(row.day) : null
        },

        bars(code: string): DailyBar[] {
            return database.prepare(`
                SELECT trade_date AS date, open_price AS open, high_price AS high, low_price AS low,
                    close_price AS close, volume_lots AS volumeLots, amount
                FROM fund_etf_daily WHERE fund_code = ? ORDER BY trade_date
            `).all(code) as unknown as DailyBar[]
        },

        saveBars(code: string, bars: DailyBar[], source: BarSource) {
            database.exec('BEGIN IMMEDIATE')
            try {
                const previous = this.source(code)
                if (previous && previous !== source) {
                    const days = new Set(bars.map((bar) => bar.date))
                    if (this.bars(code).some((bar) => !days.has(bar.date))) {
                        throw new Error('新来源缺少已保存的交易日，保留原日线')
                    }
                    database.prepare('DELETE FROM fund_etf_daily WHERE fund_code = ?').run(code)
                }
                database.prepare('INSERT OR REPLACE INTO fund_etf_sources (fund_code, source) VALUES (?, ?)').run(code, source)
                for (const bar of bars) {
                    save.run(code, bar.date, bar.open, bar.high, bar.low, bar.close, bar.volumeLots, bar.amount)
                }
                database.exec('COMMIT')
            } catch (error) {
                database.exec('ROLLBACK')
                throw error
            }
        }
    }
}
