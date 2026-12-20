import { setImmediate as yieldToEventLoop } from 'node:timers/promises'
import type { DatabaseSync } from 'node:sqlite'
import { searchFunds } from './catalog-search.js'
import type { CatalogFund, CatalogStore, FundTag, MarketQuote, SyncState } from './catalog-types.js'

const batchSize = 500

/** 建立与用户账本隔离的 SQLite 基金目录存储。 */
export function createCatalogStore(database: DatabaseSync): CatalogStore {
    let cachedNames: ReadonlyMap<string, string> | undefined
    const upsertFund = database.prepare(`
        INSERT INTO funds (fund_code, fund_name, fund_type, pinyin, pinyin_abbr)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (fund_code) DO UPDATE SET
            fund_name = excluded.fund_name,
            fund_type = coalesce(excluded.fund_type, funds.fund_type),
            pinyin = coalesce(excluded.pinyin, funds.pinyin),
            pinyin_abbr = coalesce(excluded.pinyin_abbr, funds.pinyin_abbr),
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE funds.fund_name IS NOT excluded.fund_name
            OR (excluded.fund_type IS NOT NULL AND funds.fund_type IS NOT excluded.fund_type)
            OR (excluded.pinyin IS NOT NULL AND funds.pinyin IS NOT excluded.pinyin)
            OR (excluded.pinyin_abbr IS NOT NULL AND funds.pinyin_abbr IS NOT excluded.pinyin_abbr)
    `)
    const upsertQuote = database.prepare(`
        INSERT INTO fund_latest_quotes (
            fund_code, nav_date, unit_nav, cumulative_nav, daily_change_percent, source
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (fund_code) DO UPDATE SET
            nav_date = excluded.nav_date,
            unit_nav = CASE
                WHEN excluded.nav_date > fund_latest_quotes.nav_date
                    OR (excluded.nav_date = fund_latest_quotes.nav_date AND
                        (excluded.source IN ('open', 'exchange')
                            OR fund_latest_quotes.source = 'ranking'))
                THEN excluded.unit_nav
                ELSE fund_latest_quotes.unit_nav
            END,
            cumulative_nav = CASE
                WHEN excluded.nav_date > fund_latest_quotes.nav_date THEN excluded.cumulative_nav
                WHEN excluded.nav_date = fund_latest_quotes.nav_date THEN
                    CASE
                        WHEN excluded.source IN ('open', 'exchange')
                            OR fund_latest_quotes.source = 'ranking'
                        THEN coalesce(excluded.cumulative_nav, fund_latest_quotes.cumulative_nav)
                        ELSE coalesce(fund_latest_quotes.cumulative_nav, excluded.cumulative_nav)
                    END
                ELSE fund_latest_quotes.cumulative_nav
            END,
            daily_change_percent = CASE
                WHEN excluded.nav_date > fund_latest_quotes.nav_date THEN excluded.daily_change_percent
                WHEN excluded.nav_date = fund_latest_quotes.nav_date THEN
                    CASE
                        WHEN excluded.source IN ('open', 'exchange')
                            OR fund_latest_quotes.source = 'ranking'
                        THEN coalesce(excluded.daily_change_percent, fund_latest_quotes.daily_change_percent)
                        ELSE coalesce(fund_latest_quotes.daily_change_percent, excluded.daily_change_percent)
                    END
                ELSE fund_latest_quotes.daily_change_percent
            END,
            source = CASE
                WHEN excluded.nav_date > fund_latest_quotes.nav_date
                    OR (excluded.nav_date = fund_latest_quotes.nav_date AND
                        (excluded.source IN ('open', 'exchange')
                            OR fund_latest_quotes.source = 'ranking'))
                THEN excluded.source
                ELSE fund_latest_quotes.source
            END,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE excluded.nav_date > fund_latest_quotes.nav_date
            OR (excluded.nav_date = fund_latest_quotes.nav_date AND (
                (
                    (excluded.source IN ('open', 'exchange') OR fund_latest_quotes.source = 'ranking')
                    AND (
                        excluded.unit_nav IS NOT fund_latest_quotes.unit_nav
                        OR (excluded.cumulative_nav IS NOT NULL
                            AND excluded.cumulative_nav IS NOT fund_latest_quotes.cumulative_nav)
                        OR (excluded.daily_change_percent IS NOT NULL
                            AND excluded.daily_change_percent IS NOT fund_latest_quotes.daily_change_percent)
                        OR excluded.source IS NOT fund_latest_quotes.source
                    )
                )
                OR (
                    excluded.source = 'ranking'
                    AND fund_latest_quotes.source IN ('open', 'exchange')
                    AND (
                        (fund_latest_quotes.cumulative_nav IS NULL AND excluded.cumulative_nav IS NOT NULL)
                        OR (fund_latest_quotes.daily_change_percent IS NULL
                            AND excluded.daily_change_percent IS NOT NULL)
                    )
                )
            ))
    `)
    return {
        search(query, held) {
            return searchFunds(database, query, held)
        },

        filters() {
            const types = database.prepare(`
                SELECT DISTINCT coalesce(fund_type, '未分类') AS name FROM funds ORDER BY name
            `).all().map((row) => String(row.name))
            const tags = this.listTags()
            const options = (kind: FundTag['category']) => tags.filter((tag) => tag.category === kind)
                .map(({ tagCode, tagName }) => ({ tagCode, tagName }))
            return { types, industries: options('industry'), concepts: options('concept') }
        },

        getFund(fundCode) {
            return database.prepare(`
                SELECT fund_code AS fundCode, fund_name AS fundName, fund_type AS fundType,
                    pinyin, pinyin_abbr AS pinyinAbbr
                FROM funds WHERE fund_code = ?
            `).get(fundCode) as CatalogFund | undefined
        },

        async upsertFunds(items, signal) {
            return processBatches(items, signal, (batch) => withTransaction(database, () => {
                let changed = 0
                for (const fund of batch) {
                    changed += Number(upsertFund.run(
                        fund.fundCode, fund.fundName, fund.fundType, fund.pinyin, fund.pinyinAbbr
                    ).changes > 0)
                }
                return changed
            }), () => {
                cachedNames = undefined
            })
        },

        async upsertQuotes(items, signal) {
            return processBatches(items, signal, (batch) => withTransaction(database, () => {
                let changed = 0
                for (const quote of batch) {
                    changed += Number(upsertQuote.run(
                        quote.fundCode,
                        quote.navDate,
                        quote.nav,
                        quote.cumulativeNav,
                        quote.dailyChangePercent,
                        quote.source
                    ).changes > 0)
                }
                return changed
            }))
        },

        upsertTags(items) {
            const upsert = database.prepare(`
                INSERT INTO fund_tags (tag_code, tag_name, category)
                VALUES (?, ?, ?)
                ON CONFLICT (tag_code) DO UPDATE SET
                    tag_name = excluded.tag_name,
                    category = excluded.category,
                    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                WHERE fund_tags.tag_name IS NOT excluded.tag_name
                    OR fund_tags.category IS NOT excluded.category
            `)
            return withTransaction(database, () => {
                let changed = 0
                for (const tag of items) {
                    changed += Number(upsert.run(tag.tagCode, tag.tagName, tag.category).changes > 0)
                }
                return changed
            })
        },

        replaceTagFunds(tagCode, fundCodes) {
            if (fundCodes.length === 0) {
                return 0
            }
            return withTransaction(database, () => {
                const tag = database.prepare('SELECT 1 FROM fund_tags WHERE tag_code = ?').get(tagCode)
                if (!tag) {
                    throw new Error('行业或概念标签不存在：' + tagCode)
                }

                const existing = new Set((database.prepare(
                    'SELECT fund_code FROM fund_tag_relations WHERE tag_code = ?'
                ).all(tagCode) as Array<{ fund_code: string }>).map((row) => row.fund_code))
                const next = new Set(fundCodes)
                const remove = database.prepare(
                    'DELETE FROM fund_tag_relations WHERE tag_code = ? AND fund_code = ?'
                )
                const insert = database.prepare(
                    'INSERT OR IGNORE INTO fund_tag_relations (tag_code, fund_code) VALUES (?, ?)'
                )
                let changed = 0
                for (const fundCode of existing) {
                    if (!next.has(fundCode)) {
                        changed += Number(remove.run(tagCode, fundCode).changes)
                    }
                }
                for (const fundCode of next) {
                    changed += Number(insert.run(tagCode, fundCode).changes)
                }
                return changed
            })
        },

        listTags() {
            return database.prepare(`
                SELECT tag_code AS tagCode, tag_name AS tagName, category
                FROM fund_tags ORDER BY category, tag_name, tag_code
            `).all() as unknown as FundTag[]
        },

        listFundTags(fundCode) {
            return database.prepare(`
                SELECT t.tag_code AS tagCode, t.tag_name AS tagName, t.category
                FROM fund_tags t
                JOIN fund_tag_relations r ON r.tag_code = t.tag_code
                WHERE r.fund_code = ?
                ORDER BY t.category, t.tag_name, t.tag_code
            `).all(fundCode) as unknown as FundTag[]
        },

        getNames() {
            if (!cachedNames) {
                cachedNames = new Map((database.prepare(
                    'SELECT fund_code, fund_name FROM funds ORDER BY fund_code'
                ).all() as Array<{ fund_code: string; fund_name: string }>).map(
                    (row) => [row.fund_code, row.fund_name]
                ))
            }
            return cachedNames
        },

        getQuote(fundCode) {
            return database.prepare(`
                SELECT fund_code AS fundCode, nav_date AS navDate, unit_nav AS nav,
                    cumulative_nav AS cumulativeNav, daily_change_percent AS dailyChangePercent, source
                FROM fund_latest_quotes WHERE fund_code = ?
            `).get(fundCode) as MarketQuote | undefined
        },

        listTagFunds(tagCode) {
            return (database.prepare(`
                SELECT fund_code FROM fund_tag_relations WHERE tag_code = ? ORDER BY fund_code
            `).all(tagCode) as Array<{ fund_code: string }>).map((row) => row.fund_code)
        },

        replaceEtfs(items) {
            return withTransaction(database, () => {
                const existing = database.prepare('SELECT fund_code FROM fund_etfs').all()
                const codes = new Set(items.map((item) => item.fundCode))
                const remove = database.prepare('DELETE FROM fund_etfs WHERE fund_code = ?')
                const save = database.prepare(`
                    INSERT INTO fund_etfs (fund_code, market) VALUES (?, ?)
                    ON CONFLICT(fund_code) DO UPDATE SET market = excluded.market WHERE market != excluded.market
                `)
                let changes = 0
                for (const row of existing) {
                    if (!codes.has(String(row.fund_code))) changes += Number(remove.run(row.fund_code).changes)
                }
                for (const item of items) changes += Number(save.run(item.fundCode, item.market).changes)
                return changes
            })
        },

        getEtfMarket(code) {
            const row = database.prepare('SELECT market FROM fund_etfs WHERE fund_code = ?').get(code)
            return row?.market === 'SH' || row?.market === 'SZ' ? row.market : null
        },

        getState(taskKey) {
            return database.prepare(`
                SELECT task_key AS taskKey, last_success_at AS lastSuccessAt,
                    last_attempt_at AS lastAttemptAt, retry_count AS retryCount,
                    next_retry_at AS nextRetryAt, last_error AS lastError
                FROM fund_sync_states WHERE task_key = ?
            `).get(taskKey) as SyncState | undefined
        },

        saveState(state) {
            database.prepare(`
                INSERT INTO fund_sync_states (
                    task_key, last_success_at, last_attempt_at, retry_count, next_retry_at, last_error
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (task_key) DO UPDATE SET
                    last_success_at = excluded.last_success_at,
                    last_attempt_at = excluded.last_attempt_at,
                    retry_count = excluded.retry_count,
                    next_retry_at = excluded.next_retry_at,
                    last_error = excluded.last_error,
                    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            `).run(
                state.taskKey,
                state.lastSuccessAt,
                state.lastAttemptAt,
                state.retryCount,
                state.nextRetryAt,
                state.lastError
            )
        }
    }
}

/** 按最多 500 条一批写入，并在批次之间响应取消和让出事件循环。 */
async function processBatches<T>(
    items: T[],
    signal: AbortSignal | undefined,
    writeBatch: (batch: T[]) => number,
    onChanged?: () => void
): Promise<number> {
    let changed = 0
    for (let index = 0; index < items.length; index += batchSize) {
        signal?.throwIfAborted()
        const batch = items.slice(index, index + batchSize)
        const batchChanged = writeBatch(batch)
        changed += batchChanged
        if (batchChanged > 0) {
            onChanged?.()
        }
        if (index + batchSize < items.length) {
            await yieldToEventLoop()
        }
    }
    signal?.throwIfAborted()
    return changed
}

/** 每个写批次原子提交，失败时回滚本批并保留此前成功批次。 */
function withTransaction<T>(database: DatabaseSync, operation: () => T): T {
    database.exec('BEGIN IMMEDIATE')
    try {
        const result = operation()
        database.exec('COMMIT')
        return result
    } catch (error) {
        database.exec('ROLLBACK')
        throw error
    }
}
