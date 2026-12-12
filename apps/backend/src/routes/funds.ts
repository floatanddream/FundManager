import type { FundNameResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { failure, success } from '../response.js'

interface FundParams {
    fundCode: string;    //基金代码(必填)
}

/** 基金名称优先来自公共目录，目录无匹配时查找当前账本的交易记录。 */
const funds: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Params: FundParams }>('/api/funds/:fundCode/name', {
        preHandler: authenticateLedger,
        schema: {
            params: {
                type: 'object',
                required: ['fundCode'],
                properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
            }
        }
    }, getFundName)
}

/**
 * 按基金代码查找交易录入所用的基金名称。
 *
 * @remarks 先查询公共基金目录，未匹配时查找当前账本的交易名称。接口要求有效的账本访问令牌。
 * @param request 包含六位基金代码和认证后绑定的账本用户
 * @param reply 用于设置当前 HTTP 响应的状态码
 * @returns 基金名称及其来源提示。未找到名称时返回 404，公共目录不可用且无历史名称时返回 503
 */
async function getFundName(request: FastifyRequest<{ Params: FundParams }>, reply: FastifyReply) {
    const { fundCode } = request.params
    if (!request.server.ledgerStore || !request.ledgerUserId) {
        return reply.code(503).send(ledgerNotConfigured())
    }
    const catalog = await request.server.getFundCatalog()
    const catalogName = catalog.names.get(fundCode)
    if (catalogName) {
        return success<FundNameResponse>({ fundName: catalogName }, `已从基金目录查询到基金 ${fundCode} 的名称`)
    }

    const savedTrade = request.server.ledgerStore.listTrades(request.ledgerUserId)
        .find((trade) => !trade.voided && trade.fundCode === fundCode)
    if (savedTrade) {
        return success<FundNameResponse>({ fundName: savedTrade.fundName }, `已从账本交易记录查询到基金 ${fundCode} 的名称`)
    }
    if (!catalog.available) {
        return reply.code(503).send(failure('FUND_CATALOG_UNAVAILABLE', '基金目录暂不可用，请手动填写基金名称'))
    }
    return reply.code(404).send(failure('FUND_NOT_FOUND', `未查到基金 ${fundCode} 的名称，请检查代码或手动填写`))
}

export default funds
