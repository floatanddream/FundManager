import type { DatabaseSync } from 'node:sqlite'

/** 同一连接上的写入必须同步完成，异步计算在开启事务前执行。 */
export function inTransaction<T>(database: DatabaseSync, write: () => T): T {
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
