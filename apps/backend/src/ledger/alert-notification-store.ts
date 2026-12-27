import type { DatabaseSync } from 'node:sqlite'
import type { AlertHistoryQuery, AlertHistoryResponse, AlertNotification } from '@fundmanager/contracts'

export interface AlertNotificationStore {
    insert(userId: string, message: AlertNotification): void

    list(userId: string, query: AlertHistoryQuery): AlertHistoryResponse

    unreadCount(userId: string): number

    markRead(userId: string, id: string, now: string): 'updated' | 'unchanged' | 'missing'

    markAllRead(userId: string, now: string): boolean
}

type NotificationRow = Omit<AlertNotification, 'snapshot'> & {
    snapshot: string;    //保存时序列化的触发依据(必填)
}

const selectNotification = `
    SELECT id, rule_id AS ruleId, fund_code AS fundCode, fund_name AS fundName, condition, frequency,
        threshold, actual_value AS actualValue, baseline_value AS baselineValue, source,
        market_time AS marketTime, triggered_at AS triggeredAt, read_at AS readAt, snapshot
    FROM alert_notifications
`

/**
 * 创建账本隔离的预警消息存储。
 *
 * @remarks 写入由行情处理事务统一提交，插入失败时向调用方抛出异常。
 * @param database 已完成迁移的 SQLite 连接
 * @returns 消息读写接口
 */
export function createAlertNotificationStore(database: DatabaseSync): AlertNotificationStore {
    return {
        insert(userId, message) {
            const { id, ruleId, fundCode, fundName, condition, frequency, threshold, actualValue, baselineValue } = message
            database.prepare(`
                INSERT INTO alert_notifications (
                    id, user_id, rule_id, fund_code, fund_name, condition, frequency, threshold,
                    actual_value, baseline_value, source, market_time, triggered_at, read_at, snapshot
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(id, userId, ruleId, fundCode, fundName, condition, frequency, threshold, actualValue, baselineValue,
                message.source, message.marketTime, message.triggeredAt, message.readAt, JSON.stringify(message.snapshot))
        },

        list(userId, query) {
            const { fundCode, unreadOnly = false, page = 1, pageSize = 20 } = query
            const filter = ' WHERE user_id = ?' + (fundCode ? ' AND fund_code = ?' : '') + (unreadOnly ? ' AND read_at IS NULL' : '')
            const params = fundCode ? [userId, fundCode] : [userId]
            const count = database.prepare('SELECT COUNT(*) AS total FROM alert_notifications' + filter).get(...params)
            const rows = database.prepare(selectNotification + filter + ' ORDER BY triggered_at DESC, id DESC LIMIT ? OFFSET ?')
                .all(...params, pageSize, (page - 1) * pageSize) as unknown as NotificationRow[]
            return {
                items: rows.map((row) => ({ ...row, snapshot: JSON.parse(row.snapshot) as AlertNotification['snapshot'] })),
                total: Number(count?.total ?? 0), page, pageSize
            }
        },

        unreadCount(userId) {
            const row = database.prepare(
                'SELECT COUNT(*) AS count FROM alert_notifications WHERE user_id = ? AND read_at IS NULL'
            ).get(userId)
            return Number(row?.count ?? 0)
        },

        markRead(userId, id, now) {
            const result = database.prepare(`
                UPDATE alert_notifications SET read_at = ? WHERE user_id = ? AND id = ? AND read_at IS NULL
            `).run(now, userId, id)
            if (result.changes) return 'updated'
            const row = database.prepare('SELECT id FROM alert_notifications WHERE user_id = ? AND id = ?').get(userId, id)
            return row ? 'unchanged' : 'missing'
        },

        markAllRead(userId, now) {
            const sql = 'UPDATE alert_notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL'
            return database.prepare(sql).run(now, userId).changes > 0
        }
    }
}
