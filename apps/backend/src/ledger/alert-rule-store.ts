import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { AlertBaseline, AlertRule, CreateAlertRuleRequest, UpdateAlertRuleRequest } from '@fundmanager/contracts'
import { getBeijingDateTime } from '../funds/trading-calendar.js'
import type { AlertStateStore } from './alert-state-store.js'

/** 由后端根据交易日历和时效策略提供，不接受客户端传入的行情或时间。 */
interface WriteContext {
    now: Date;    //本次操作时间(必填)

    validSince: Date | null;    //本交易时段允许使用的最早报价时间，休市或日历未知时为空(必填，可为空)
}

export interface AlertRuleStore {
    fundName(userId: string, fundCode: string): string

    enabledForFund(fundCode: string): { userId: string; rule: AlertRule }[]

    list(userId: string, fundCode?: string): AlertRule[]

    create(userId: string, input: CreateAlertRuleRequest, context: WriteContext): AlertRule

    update(userId: string, id: string, patch: UpdateAlertRuleRequest, context: WriteContext): AlertRule | null

    remove(userId: string, id: string): boolean
}

export class AlertBaselineUnavailableError extends Error {
    constructor() {
        super('当前没有可用于设置相对预警的有效盘中估值')
    }
}

const selectRules = `
    SELECT user_id AS userId, id, fund_code AS fundCode, condition, threshold, frequency, enabled,
           baseline_nav AS baselineNav, baseline_at AS baselineAt, effective_after AS effectiveAfter,
           created_at AS createdAt, updated_at AS updatedAt
    FROM alert_rules
`

type RuleRow = Omit<AlertRule, 'baseline' | 'enabled'> & {
    userId: string;    //所属账本，仅用于内部匹配(必填)

    enabled: number;    //SQLite 整数开关(必填)

    baselineNav: number | null;    //锁定估值(必填，可为空)

    baselineAt: string | null;    //锁定报价时间(必填，可为空)
}

function toRule(row: RuleRow): AlertRule {
    const { userId, enabled, baselineNav, baselineAt, ...rule } = row
    const baseline = baselineNav !== null && baselineAt ? { nav: baselineNav, estimatedAt: baselineAt } : null
    return { ...rule, enabled: enabled === 1, baseline }
}

function lockBaseline(database: DatabaseSync, code: string, context: WriteContext): AlertBaseline {
    const { now, validSince } = context
    if (!validSince) throw new AlertBaselineUnavailableError()
    const { date } = getBeijingDateTime(now)
    const quote = database.prepare(`
        SELECT unit_nav AS nav, estimated_at AS estimatedAt FROM fund_intraday_estimates
        WHERE fund_code = ? AND trade_date = ? AND estimated_at BETWEEN ? AND ?
        ORDER BY estimated_at DESC LIMIT 1
    `).get(code, date, validSince.toISOString(), now.toISOString()) as AlertBaseline | undefined
    if (!quote) throw new AlertBaselineUnavailableError()
    return { nav: quote.nav, estimatedAt: quote.estimatedAt }
}

/** 使用账本连接的即时写事务，避免读取基准后被其他写入覆盖。 */
export function createAlertRuleStore(
    database: DatabaseSync, transaction: <T>(write: () => T) => T, states: AlertStateStore
): AlertRuleStore {
    return {
        fundName(userId, fundCode) {
            const catalog = database.prepare('SELECT fund_name FROM funds WHERE fund_code = ?').get(fundCode)
            if (catalog) return String(catalog.fund_name)
            const trade = database.prepare(`
                SELECT fund_name FROM trades WHERE user_id = ? AND fund_code = ? AND voided = 0
                ORDER BY trade_date DESC, rowid DESC LIMIT 1
            `).get(userId, fundCode)
            return String(trade?.fund_name ?? fundCode)
        },

        list(userId, fundCode) {
            const filter = fundCode === undefined ? '' : ' AND fund_code = ?'
            const query = selectRules + ' WHERE user_id = ?' + filter + ' ORDER BY created_at, id'
            const args = fundCode === undefined ? [userId] : [userId, fundCode]
            return (database.prepare(query).all(...args) as unknown as RuleRow[]).map(toRule)
        },

        enabledForFund(fundCode) {
            const query = selectRules + ' WHERE enabled = 1 AND fund_code = ?'
            const rows = database.prepare(query).all(fundCode) as unknown as RuleRow[]
            return rows.map((row) => ({ userId: row.userId, rule: toRule(row) }))
        },

        create(userId, input, context) {
            return transaction(() => {
                const { fundCode, condition, threshold, frequency = 'once', enabled = true } = input
                const relative = condition === 'relativeDrop' || condition === 'relativeRise'
                const baseline = relative ? lockBaseline(database, fundCode, context) : null
                const now = context.now.toISOString()
                const id = randomUUID()
                database.prepare('INSERT INTO ledger_accounts (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(userId)
                database.prepare(`
                    INSERT INTO alert_rules (id, user_id, fund_code, condition, threshold, frequency, enabled,
                        baseline_nav, baseline_at, effective_after, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `).run(id, userId, fundCode, condition, threshold, frequency, Number(enabled),
                    baseline?.nav ?? null, baseline?.estimatedAt ?? null, now, now, now)
                return {
                    id, fundCode, condition, threshold, frequency, enabled, baseline, effectiveAfter: now, createdAt: now, updatedAt: now
                }
            })
        },

        update(userId, id, patch, context) {
            return transaction(() => {
                const row = database.prepare(selectRules + ' WHERE user_id = ? AND id = ?').get(userId, id) as RuleRow | undefined
                if (!row) return null
                const rule = toRule(row)
                if (patch.resetBaseline && !rule.baseline) throw new Error('仅相对涨跌幅规则支持重设基准')
                const { enabled = rule.enabled, threshold = rule.threshold, frequency = rule.frequency } = patch
                const baseline = patch.resetBaseline ? lockBaseline(database, rule.fundCode, context) : rule.baseline
                const changed = threshold !== rule.threshold || baseline?.estimatedAt !== rule.baseline?.estimatedAt
                    || baseline?.nav !== rule.baseline?.nav
                if (!changed && enabled === rule.enabled && frequency === rule.frequency) return rule
                const updatedAt = context.now.toISOString()
                const reset = changed || (enabled && !rule.enabled)
                const effectiveAfter = reset ? updatedAt : rule.effectiveAfter
                if (reset) states.reset(userId, id)
                database.prepare(`
                    UPDATE alert_rules SET enabled = ?, threshold = ?, frequency = ?, baseline_nav = ?,
                        baseline_at = ?, effective_after = ?, updated_at = ? WHERE user_id = ? AND id = ?
                `).run(Number(enabled), threshold, frequency, baseline?.nav ?? null, baseline?.estimatedAt ?? null,
                    effectiveAfter, updatedAt, userId, id)
                return { ...rule, enabled, threshold, frequency, baseline, effectiveAfter, updatedAt }
            })
        },

        remove(userId, id) {
            return database.prepare('DELETE FROM alert_rules WHERE user_id = ? AND id = ?').run(userId, id).changes === 1
        }
    }
}
