import type { DatabaseSync } from 'node:sqlite'

export interface AlertRuleState {
    lastEventAt: string;    //最近处理的报价时间或净值日(必填)

    isMatched: boolean;    //上次有效行情是否满足条件(必填)

    lastTriggeredAt: string | null;    //上次提醒的 UTC 时间(必填，可为空)

    lastTriggeredDate: string | null;    //上次提醒对应的交易日或净值日(必填，可为空)
}

export interface AlertStateStore {
    get(userId: string, ruleId: string): AlertRuleState | null

    save(userId: string, ruleId: string, state: AlertRuleState, now: string): void

    reset(userId: string, ruleId: string): void

    disableRule(userId: string, ruleId: string, now: string): void
}

/**
 * 创建预警运行状态存储。调用方负责在行情处理事务中更新状态与消息。
 *
 * @param database 已完成迁移的账本数据库
 * @returns 按账本隔离的状态存储
 */
export function createAlertStateStore(database: DatabaseSync): AlertStateStore {
    return {
        get(userId, ruleId) {
            const row = database.prepare(`
                SELECT last_event_at AS lastEventAt, is_matched AS isMatched,
                    last_triggered_at AS lastTriggeredAt, last_triggered_date AS lastTriggeredDate
                FROM alert_rule_states WHERE user_id = ? AND rule_id = ?
            `).get(userId, ruleId) as unknown as (Omit<AlertRuleState, 'isMatched'> & { isMatched: number }) | undefined
            return row ? { ...row, isMatched: row.isMatched === 1 } : null
        },

        save(userId, ruleId, state, now) {
            database.prepare(`
                INSERT INTO alert_rule_states
                    (user_id, rule_id, last_event_at, is_matched, last_triggered_at, last_triggered_date, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (user_id, rule_id) DO UPDATE SET
                    last_event_at = excluded.last_event_at, is_matched = excluded.is_matched,
                    last_triggered_at = excluded.last_triggered_at, last_triggered_date = excluded.last_triggered_date,
                    updated_at = excluded.updated_at
            `).run(userId, ruleId, state.lastEventAt, Number(state.isMatched), state.lastTriggeredAt, state.lastTriggeredDate, now)
        },

        reset(userId, ruleId) {
            database.prepare('DELETE FROM alert_rule_states WHERE user_id = ? AND rule_id = ?').run(userId, ruleId)
        },

        disableRule(userId, ruleId, now) {
            database.prepare('UPDATE alert_rules SET enabled = 0, updated_at = ? WHERE user_id = ? AND id = ?')
                .run(now, userId, ruleId)
        }
    }
}
