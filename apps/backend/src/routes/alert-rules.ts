import type { AlertRule, AlertRuleResponse, CreateAlertRuleRequest, UpdateAlertRuleRequest } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { getAlertContext, findAlertFund } from '../ledger/alert-context.js'
import { AlertBaselineUnavailableError } from '../ledger/alert-rule-store.js'
import { alertRuleSchema } from '../ledger/alert-schema.js'
import { buildAlertSummary } from '../ledger/alert-summary.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { responseSchema, sendFailure, success } from '../response.js'

const conditions = ['navBelow', 'navAbove', 'dailyDrop', 'dailyRise', 'relativeDrop', 'relativeRise', 'holdingLoss']
const frequencies = ['once', 'daily', 'eachCrossing']
const thresholdSchema = { type: 'number', exclusiveMinimum: 0 }
const frequencySchema = { type: 'string', enum: frequencies }
const idSchema = { type: 'object', required: ['id'], properties: { id: { type: 'string', minLength: 1 } } }
const fundCodeSchema = { type: 'string', pattern: '^[0-9]{6}$' }

/** 注册当前账本的预警规则管理接口。 */
const alertRules: FastifyPluginAsync = async (fastify) => {
    fastify.get('/api/alerts/rules', {
        preHandler: authenticateLedger,
        schema: { response: { 200: responseSchema({ type: 'array', items: alertRuleSchema }) } }
    }, listAlertRules)

    fastify.post<{ Body: CreateAlertRuleRequest }>('/api/alerts/rules', {
        preHandler: authenticateLedger,
        schema: {
            body: {
                type: 'object', additionalProperties: false, required: ['fundCode', 'condition', 'threshold'],
                properties: {
                    fundCode: fundCodeSchema, condition: { type: 'string', enum: conditions },
                    threshold: thresholdSchema, frequency: frequencySchema, enabled: { type: 'boolean' }
                }
            },
            response: { 200: responseSchema(alertRuleSchema) }
        }
    }, createAlertRule)

    fastify.patch<{ Params: { id: string }; Body: UpdateAlertRuleRequest }>('/api/alerts/rules/:id', {
        preHandler: authenticateLedger,
        schema: {
            params: idSchema,
            body: {
                type: 'object', additionalProperties: false, minProperties: 1,
                properties: {
                    threshold: thresholdSchema, frequency: frequencySchema,
                    enabled: { type: 'boolean' }, resetBaseline: { type: 'boolean' }
                }
            },
            response: { 200: responseSchema(alertRuleSchema) }
        }
    }, updateAlertRule)

    fastify.delete<{ Params: { id: string } }>('/api/alerts/rules/:id', {
        preHandler: authenticateLedger,
        schema: {
            params: idSchema,
            response: { 200: responseSchema({ type: 'object', required: ['id'], properties: { id: { type: 'string' } } }) }
        }
    }, deleteAlertRule)
}

/**
 * 查询当前账本的预警规则和各规则的数据暂停原因。
 *
 * @param request 已认证的账本身份
 * @param reply 未配置账本时设置错误状态
 * @returns 当前账本的规则列表
 * @remarks 按基金计算一次摘要，同一基金的多档规则分别返回。
 */
async function listAlertRules(request: FastifyRequest, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    const context = await getAlertContext()
    const rules = store.alerts.list(userId)
    const summaries = new Map<string, AlertRuleResponse[]>()
    for (const { fundCode } of rules) {
        if (summaries.has(fundCode)) continue
        const name = findAlertFund(request.server, userId, fundCode) ?? fundCode
        const summary = buildAlertSummary(store, userId, fundCode, name, context, request.server.catalogStore)
        summaries.set(fundCode, summary.rules)
    }
    return success(rules.map((rule) => summaries.get(rule.fundCode)!.find((item) => item.id === rule.id)!),
        `已查询当前账本的 ${rules.length} 条预警规则`)
}

/**
 * 为当前账本创建指定基金的一条独立预警规则。
 *
 * @param request 已认证的账本身份和规则条件
 * @param reply 校验失败或缺少相对基准时设置错误状态
 * @returns 新规则及其数据暂停原因
 * @remarks 相对规则从服务端有效报价锁定基准，持仓亏损仅允许当前持有基金。
 */
async function createAlertRule(request: FastifyRequest<{ Body: CreateAlertRuleRequest }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    const input = request.body
    const name = findAlertFund(request.server, userId, input.fundCode)
    if (!name) return sendFailure(reply, 404, 'FUND_NOT_FOUND', '未找到指定基金')
    const fundType = request.server.catalogStore?.getFund(input.fundCode)?.fundType
    if (fundType?.includes('货币') && input.condition !== 'holdingLoss') {
        return sendFailure(reply, 400, 'UNSUPPORTED_FUND', '货币基金暂不支持盘中估值预警')
    }
    if (!validThreshold(input.threshold, input.condition)) {
        return sendFailure(reply, 400, 'INVALID_THRESHOLD', '预警阈值精度或幅度无效')
    }
    const context = await getAlertContext()
    const catalog = request.server.catalogStore
    if (input.condition === 'holdingLoss' && !buildAlertSummary(store, userId, input.fundCode, name, context, catalog).position) {
        return sendFailure(reply, 409, 'NO_POSITION', '当前账本未持有该基金，无法设置持仓亏损预警')
    }
    try {
        const rule = store.alerts.create(userId, input, context)
        const saved = buildAlertSummary(store, userId, input.fundCode, name, context, catalog)
        return success(ruleResponse(rule, saved.rules), '已创建基金预警规则')
    } catch (error) {
        if (error instanceof AlertBaselineUnavailableError) return sendFailure(reply, 409, 'BASELINE_UNAVAILABLE', error.message)
        throw error
    }
}

/**
 * 修改当前账本的一条预警规则。
 *
 * @param request 规则编号及需要修改的阈值、频率、开关或重设基准标记
 * @param reply 规则不存在、持仓资格或基准无效时设置错误状态
 * @returns 修改后的规则及数据暂停原因
 * @remarks 普通修改保留基准，显式重设时由服务端锁定有效报价。
 */
async function updateAlertRule(
    request: FastifyRequest<{ Params: { id: string }; Body: UpdateAlertRuleRequest }>, reply: FastifyReply
) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    const rule = store.alerts.list(userId).find((item) => item.id === request.params.id)
    if (!rule) return sendFailure(reply, 404, 'ALERT_NOT_FOUND', '当前账本中没有该预警规则')
    const patch = request.body
    if (!Object.keys(patch).length) return sendFailure(reply, 400, 'INVALID_REQUEST', '请指定需要修改的预警设置')
    if (patch.threshold !== undefined && !validThreshold(patch.threshold, rule.condition)) {
        return sendFailure(reply, 400, 'INVALID_THRESHOLD', '预警阈值精度或幅度无效')
    }
    if (patch.resetBaseline && !rule.baseline) {
        return sendFailure(reply, 400, 'INVALID_BASELINE', '仅相对涨跌幅预警支持重设基准')
    }
    const context = await getAlertContext()
    const name = findAlertFund(request.server, userId, rule.fundCode) ?? rule.fundCode
    const catalog = request.server.catalogStore
    if (rule.condition === 'holdingLoss' && patch.enabled
        && !buildAlertSummary(store, userId, rule.fundCode, name, context, catalog).position) {
        return sendFailure(reply, 409, 'NO_POSITION', '当前账本未持有该基金，无法开启持仓亏损预警')
    }
    try {
        const updated = store.alerts.update(userId, rule.id, patch, context)
        if (!updated) return sendFailure(reply, 404, 'ALERT_NOT_FOUND', '当前账本中没有该预警规则')
        const saved = buildAlertSummary(store, userId, rule.fundCode, name, context, catalog)
        return success(ruleResponse(updated, saved.rules), '已保存基金预警规则')
    } catch (error) {
        if (error instanceof AlertBaselineUnavailableError) return sendFailure(reply, 409, 'BASELINE_UNAVAILABLE', error.message)
        throw error
    }
}

/**
 * 删除当前账本指定的一条预警规则。
 *
 * @param request 已认证的账本身份及规则编号
 * @param reply 规则不存在时设置错误状态
 * @returns 已删除的规则编号
 * @remarks 同一基金的其他规则不受影响。
 */
async function deleteAlertRule(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const store = request.server.ledgerStore
    const userId = request.ledgerUserId
    if (!store || !userId) return ledgerNotConfigured(reply)
    const { id } = request.params
    if (!store.alerts.remove(userId, id)) return sendFailure(reply, 404, 'ALERT_NOT_FOUND', '当前账本中没有该预警规则')
    return success({ id }, '已删除基金预警规则')
}

// 净值沿用交易净值的八位精度，百分比按四位小数保存。
function validThreshold(value: number, condition: AlertRule['condition']): boolean {
    const nav = condition === 'navBelow' || condition === 'navAbove'
    const decimals = nav ? 8 : 4
    const drop = condition === 'dailyDrop' || condition === 'relativeDrop' || condition === 'holdingLoss'
    return Number.isFinite(value) && value > 0 && (!drop || value <= 100) && Number(value.toFixed(decimals)) === value
}

// 从写入后的摘要读取规则的数据暂停原因。
function ruleResponse(rule: AlertRule, previous: AlertRuleResponse[]): AlertRuleResponse {
    const matching = previous.find((item) => item.id === rule.id)
    if (!matching) throw new Error('未找到刚保存的预警规则')
    return matching
}

export default alertRules
