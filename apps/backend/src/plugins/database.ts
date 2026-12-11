import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import fp from 'fastify-plugin'
import { createSqliteLedgerStore } from '../ledger/sqlite-store.js'
import type { LedgerStore } from '../ledger/store.js'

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
    database.exec(readFileSync(findMigrationFile(), 'utf8'))

    fastify.decorate('ledgerStore', createSqliteLedgerStore(database))
    fastify.addHook('onClose', async () => database.close())
})

// 从项目根目录或编译后的插件目录定位迁移文件。
function findMigrationFile(): string {
    const candidates = [
        resolve(process.cwd(), 'databases', '001_initial.sql'),
        resolve(__dirname, '../../../../databases/001_initial.sql')
    ]
    const migrationFile = candidates.find((candidate) => existsSync(candidate))

    if (!migrationFile) {
        throw new Error('找不到数据库迁移文件 databases/001_initial.sql')
    }

    return migrationFile
}

declare module 'fastify' {
    interface FastifyInstance {
        ledgerStore: LedgerStore | null;    //账本存储实例，未配置时为空(必填，可为空)
    }
}
