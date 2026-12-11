import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { fetchConfirmedNav, type CollectedFundNav } from '../funds/nav-collector.js'
import { authenticateLedger } from '../ledger/http.js'
import { failure, responseSchema, success } from '../response.js'

interface FundNavParams {
    fundCode: string;    //基金代码(必填)
}

const quoteSchema = {
    type: 'object',
    nullable: true,
    required: ['fundCode', 'navDate', 'nav'],
    properties: { fundCode: { type: 'string' }, navDate: { type: 'string' }, nav: { type: 'number' } }
}

/** 采集成功且结果有效时才写入净值，采集暂缺时保留已有数据。 */
const fundNav: FastifyPluginAsync = async (fastify) => {
    fastify.post<{ Params: FundNavParams }>('/api/funds/:fundCode/nav/sync', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
            },
            response: {
                200: responseSchema({
                    type: 'object',
                    required: ['fundCode', 'status', 'quote'],
                    properties: {
                        fundCode: { type: 'string' },
                        status: { type: 'string', enum: ['updated', 'unchanged', 'no_data'] },
                        quote: quoteSchema
                    }
                })
            }
        }
    }, syncFundNav)
}

/**
 * 手动同步指定基金的最新确认净值。
 *
 * @remarks 校验采集结果后，按基金代码和净值日期写入或更新。采集失败或无数据时保留已有净值。
 * @param request 包含六位基金代码和当前账本身份
 * @param reply 用于设置当前 HTTP 响应的状态码
 * @returns 写入、无变化或无数据的结果。采集服务不可用时返回 502，服务地址未配置时返回 503
 */
async function syncFundNav(request: FastifyRequest<{ Params: FundNavParams }>, reply: FastifyReply) {
    const { fundCode } = request.params
    const store = request.server.ledgerStore
    const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
    if (!store) {
        return reply.code(503).send(failure('LEDGER_NOT_CONFIGURED', '账本服务尚未配置'))
    }
    if (!collectorUrl) {
        return reply.code(503).send(failure('FUND_NAV_COLLECTOR_NOT_CONFIGURED', '后端尚未配置基金采集服务地址'))
    }

    let quote: CollectedFundNav | null
    try {
        quote = await fetchConfirmedNav(collectorUrl, fundCode)
    } catch (error) {
        request.log.warn({ err: error, fundCode }, '确认净值同步失败')
        return reply.code(502).send(failure('FUND_NAV_COLLECTOR_UNAVAILABLE', `暂时无法同步基金 ${fundCode} 的确认净值，请稍后重试`))
    }
    if (!quote) {
        return success({ fundCode, status: 'no_data', quote: null }, `暂未获取到基金 ${fundCode} 的确认净值`)
    }

    const updated = store.saveConfirmedNav(fundCode, { nav: quote.nav, navDate: quote.navDate, source: 'confirmed' })
    const result = updated ? '已更新' : '无变化'
    return success({ fundCode, status: updated ? 'updated' : 'unchanged', quote },
        `基金 ${fundCode} 的 ${quote.navDate} 确认净值${result}`)
}

export default fundNav
