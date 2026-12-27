import type { AlertRefreshResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { refreshAlertEstimate } from '../funds/alert-refresh.js'
import { findAlertFund, getAlertContext } from '../ledger/alert-context.js'
import { alertSummarySchema } from '../ledger/alert-schema.js'
import { buildAlertSummary } from '../ledger/alert-summary.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { responseSchema, sendFailure, success } from '../response.js'

interface FundRequest {
    Params: { fundCode: string };    //预警目标基金(必填)
}

const params = {
    type: 'object', required: ['fundCode'], properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
}

const messages = {
    closed: '当前休市，仅展示已保存的行情',
    updated: '已更新盘中估值',
    unchanged: '估值时间未变，已保留当前报价',
    missing: '数据源暂无估值，已保留已有行情',
    stale: '报价已过期或早于已有报价，未更新估值',
    cached: '已复用最近 30 秒内的估值查询结果'
}

/** 预警单独提供行情入口，未持有基金也可先取得相对预警基准。 */
const alertFunds: FastifyPluginAsync = async (fastify) => {
    fastify.get<FundRequest>('/api/alerts/funds/:fundCode', {
        preHandler: authenticateLedger,
        schema: { params, response: { 200: responseSchema(alertSummarySchema) } }
    }, readAlertFund)

    fastify.post<FundRequest>('/api/alerts/funds/:fundCode/refresh', {
        preHandler: authenticateLedger,
        schema: {
            params,
            response: {
                200: responseSchema({
                    type: 'object', required: ['status', 'summary'],
                    properties: { status: { type: 'string', enum: Object.keys(messages) }, summary: alertSummarySchema }
                })
            }
        }
    }, refreshAlertFund)
}

/**
 * 查询指定基金的盘中行情、持仓和预警设置。
 *
 * @param request 包含基金代码及认证账本
 * @param reply 基金不存在时返回 404
 * @returns 最近保存的报价及当前数据可用性
 * @remarks 只读取当前账本的持仓和规则，不触发估值采集。
 */
async function readAlertFund(request: FastifyRequest<FundRequest>, reply: FastifyReply) {
    const { server, ledgerUserId, params: { fundCode } } = request
    if (!server.ledgerStore || !ledgerUserId) return ledgerNotConfigured(reply)
    const name = findAlertFund(server, ledgerUserId, fundCode)
    if (!name) return sendFailure(reply, 404, 'FUND_NOT_FOUND', '未找到基金 ' + fundCode)
    const context = await getAlertContext()
    const summary = buildAlertSummary(server.ledgerStore, ledgerUserId, fundCode, name, context, server.catalogStore)
    return success(summary, '已读取基金 ' + fundCode + ' 的行情与预警规则')
}

/**
 * 手动更新当前基金的盘中估值。
 *
 * @param request 包含基金代码及认证账本
 * @param reply 采集失败或交易日历不可用时返回错误状态
 * @returns 本次刷新结果以及当前账本的最新摘要
 * @remarks 同一基金只复用公共行情，不修改已锁定的相对预警基准。
 */
async function refreshAlertFund(request: FastifyRequest<FundRequest>, reply: FastifyReply) {
    const { server, ledgerUserId, params: { fundCode } } = request
    const store = server.ledgerStore
    if (!store || !ledgerUserId) return ledgerNotConfigured(reply)
    const name = findAlertFund(server, ledgerUserId, fundCode)
    if (!name) return sendFailure(reply, 404, 'FUND_NOT_FOUND', '未找到基金 ' + fundCode)
    if (server.catalogStore?.getFund(fundCode)?.fundType?.includes('货币')) {
        return sendFailure(reply, 400, 'UNSUPPORTED_ESTIMATE', '货币基金暂不支持盘中估值')
    }
    let context = await getAlertContext()
    let status: AlertRefreshResponse['status'] = 'closed'
    if (context.market !== 'closed') {
        const url = process.env.FUND_NAV_COLLECTOR_URL?.trim()
        if (!url) return sendFailure(reply, 503, 'COLLECTOR_NOT_CONFIGURED', '尚未配置盘中估值采集服务')
        if (context.market === 'unknown') return sendFailure(reply, 503, 'CALENDAR_UNAVAILABLE', '无法确认交易日，暂未更新估值')
        try {
            status = await refreshAlertEstimate(store, url, fundCode, context)
        } catch (err) {
            request.log.warn({ err, fundCode }, '手动更新盘中估值失败')
            return sendFailure(reply, 502, 'ESTIMATE_UNAVAILABLE', '盘中估值更新失败，已保留已有行情')
        }
        context = await getAlertContext()
    }
    const summary = buildAlertSummary(store, ledgerUserId, fundCode, name, context, server.catalogStore)
    return success<AlertRefreshResponse>({ status, summary }, messages[status])
}

export default alertFunds
