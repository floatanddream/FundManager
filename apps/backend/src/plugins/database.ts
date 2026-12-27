import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import fp from 'fastify-plugin'
import { createAuthStore } from '../auth/store.js'
import { createSqliteLedgerStore } from '../ledger/sqlite-store.js'
import type { LedgerStore } from '../ledger/store.js'
import { createCatalogStore } from '../funds/catalog-store.js'
import type { CatalogStore } from '../funds/catalog-types.js'
import { createProfileService } from '../funds/fund-profile.js'
import { createProfileStore } from '../funds/fund-profile-store.js'
import { createHistoryStore } from '../funds/history-store.js'
import { createHistoryService } from '../funds/history.js'

const migrationNames = [
    '001_initial.sql',
    '002_intraday_estimates.sql',
    '003_trade_dividends.sql',
    '004_trade_orders.sql',
    '005_trade_revisions.sql',
    '006_fund_industry_allocations.sql',
    '007_portfolio.sql',
    '008_fund_catalog.sql',
    '009_fund_profiles.sql',
    '010_fund_history.sql',
    '011_indices.sql',
    '012_portfolio_history.sql',
    '013_nullable_portfolio_weights.sql',
    '014_alert_rules.sql',
    '015_alert_notifications.sql',
    '016_auth_accounts.sql'
]

/** 根据服务端配置打开 SQLite 账本并应用幂等迁移。 */
export default fp(async (fastify) => {
    const databasePath = process.env.FUND_LEDGER_DB_PATH

    if (!databasePath) {
        fastify.decorate('authStore', null)
        fastify.decorate('ledgerStore', null)
        fastify.decorate('catalogStore', null)
        fastify.decorate('fundProfiles', null)
        fastify.decorate('fundHistory', null)
        return
    }

    if (databasePath !== ':memory:') {
        mkdirSync(dirname(resolve(databasePath)), { recursive: true })
    }

    const database = new DatabaseSync(databasePath)
    database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    try {
        applyMigrations(database)
    } catch (error) {
        database.close()
        throw error
    }

    fastify.decorate('authStore', createAuthStore(database))
    fastify.decorate('ledgerStore', createSqliteLedgerStore(database))
    const catalog = createCatalogStore(database)
    const profiles = createProfileService(createProfileStore(database), catalog, fastify.log)
    fastify.decorate('catalogStore', catalog)
    fastify.decorate('fundProfiles', profiles)
    const history = createHistoryService(createHistoryStore(database), catalog, fastify.log)
    fastify.decorate('fundHistory', history)
    fastify.addHook('onClose', async () => {
        await Promise.all([profiles.close(), history.close()])
        database.close()
    })
})

// 从项目根目录或编译后的插件目录定位迁移文件。
function findMigrationFile(name: string): string {
    const candidates = [
        resolve(process.cwd(), 'databases', name),
        resolve(__dirname, '../../../../databases', name)
    ]
    const migrationFile = candidates.find((candidate) => existsSync(candidate))

    if (!migrationFile) {
        throw new Error(`找不到数据库迁移文件 databases/${name}`)
    }

    return migrationFile
}

/**
 * 按版本顺序升级已打开的账本，持有写锁后检查列约束，避免并发重复迁移。
 * @param database 由调用方管理生命周期的 SQLite 连接
 */
export function applyMigrations(database: DatabaseSync): void {
    for (const name of migrationNames) {
        const sql = readFileSync(findMigrationFile(name), 'utf8')
        const column = name === '003_trade_dividends.sql' ? 'dividend_amount'
            : name === '005_trade_revisions.sql' ? 'version' : null
        if (!column && name !== '012_portfolio_history.sql' && name !== '013_nullable_portfolio_weights.sql') {
            database.exec(sql)
            continue
        }
        database.exec('BEGIN IMMEDIATE')
        try {
            const applied = column
                ? database.prepare('PRAGMA table_info(trades)').all().some((item) => item.name === column)
                : portfolioMigrationApplied(database, name)
            if (!applied) database.exec(sql)
            database.exec('COMMIT')
        } catch (error) {
            database.exec('ROLLBACK')
            throw error
        }
    }
}

// 早期版本已有存托凭证列，但 stock、bond、cash 可能仍带 NOT NULL。
function portfolioMigrationApplied(database: DatabaseSync, name: string): boolean {
    const columns = database.prepare('PRAGMA table_info(fund_asset_allocations)').all()
    if (name === '012_portfolio_history.sql') return columns.some((item) => item.name === 'depositary_receipts')
    return !columns.some((item) => ['stock', 'bond', 'cash'].includes(String(item.name)) && item.notnull === 1)
}

declare module 'fastify' {
    interface FastifyInstance {
        authStore: ReturnType<typeof createAuthStore> | null;    //账号与会话存储，未配置时为空(必填，可为空)

        ledgerStore: LedgerStore | null;    //账本存储实例，未配置时为空(必填，可为空)

        catalogStore: CatalogStore | null;    //公共基金目录存储实例，未配置时为空(必填，可为空)

        fundProfiles: ReturnType<typeof createProfileService> | null;    //按需加载公共基金档案(必填，可为空)

        fundHistory: ReturnType<typeof createHistoryService> | null;    //公开公告与场内日线(必填，可为空)
    }
}
