import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import fp from 'fastify-plugin'
import { createSqliteLedgerStore } from '../ledger/sqlite-store.js'
import type { LedgerStore } from '../ledger/store.js'

const migrationNames = [
    '001_initial.sql',
    '002_intraday_estimates.sql',
    '003_trade_dividends.sql',
    '004_trade_orders.sql'
]

/** 根据服务端配置打开 SQLite 账本并应用幂等迁移。 */
export default fp(async (fastify) => {
    const databasePath = process.env.FUND_LEDGER_DB_PATH

    if (!databasePath) {
        fastify.decorate('ledgerStore', null)
        return
    }

    if (databasePath !== ':memory:') {
        mkdirSync(dirname(resolve(databasePath)), { recursive: true })
    }

    const database = new DatabaseSync(databasePath)
    database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    try {
        for (const name of migrationNames) {
            if (name === '003_trade_dividends.sql') {
                database.exec('BEGIN IMMEDIATE')
                try {
                    if (!hasDividendColumns(database)) {
                        database.exec(readFileSync(findMigrationFile(name), 'utf8'))
                    }
                    database.exec('COMMIT')
                } catch (error) {
                    database.exec('ROLLBACK')
                    throw error
                }
                continue
            }
            database.exec(readFileSync(findMigrationFile(name), 'utf8'))
        }
    } catch (error) {
        database.close()
        throw error
    }

    fastify.decorate('ledgerStore', createSqliteLedgerStore(database))
    fastify.addHook('onClose', async () => database.close())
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

// 新增分红字段后跳过迁移，避免重复改写旧交易表。
function hasDividendColumns(database: DatabaseSync): boolean {
    const columns = database.prepare('PRAGMA table_info(trades)').all() as Array<{ name: string }>
    return columns.some((column) => column.name === 'dividend_amount')
}

declare module 'fastify' {
    interface FastifyInstance {
        ledgerStore: LedgerStore | null;    //账本存储实例，未配置时为空(必填，可为空)
    }
}
