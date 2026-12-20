import type { FundNavHistoryQuery, FundNavHistoryResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { checkHistoryAccess, fundParams, historyFields, type FundHistoryRequest } from '../funds/history-schema.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { pointSchema, readNavHistory } from '../funds/public-nav.js'
import { responseSchema, sendFailure, success } from '../response.js'

type NavRequest = FundHistoryRequest & { Querystring: FundNavHistoryQuery }

const navHistory: FastifyPluginAsync = async (fastify) => {
    fastify.get<NavRequest>('/api/funds/:fundCode/nav-history', {
        preHandler: checkHistoryAccess,
        schema: {
            params: fundParams,
            querystring: {
                type: 'object',
                properties: {
                    startDate: { type: 'string', format: 'date' },
                    endDate: { type: 'string', format: 'date' },
                    page: { type: 'integer', minimum: 1, default: 1 },
                    pageSize: { type: 'integer', enum: [20, 50, 100], default: 20 }
                }
            },
            response: { 200: responseSchema({
                type: 'object',
                required: ['fundCode', 'status', 'items', 'total', 'page', 'pageSize', 'source'],
                properties: {
                    ...historyFields,
                    items: { type: 'array', items: pointSchema },
                    total: { type: 'integer' }, page: { type: 'integer' }, pageSize: { type: 'integer' },
                    source: { type: ['string', 'null'] }
                }
            }) }
        }
    }, getNavHistory)
}

/**
 * 按日期倒序分页查询公开净值，保留日增长率缺失值。
 * @param request 基金代码、可选日期范围和分页参数
 * @param reply 返回起止日期无效的错误
 * @returns 筛选后的总记录数、当前页及数据来源
 * @remarks 需要账本认证，未持有的基金也可查询。
 */
async function getNavHistory(request: FastifyRequest<NavRequest>, reply: FastifyReply) {
    const { fundCode } = request.params
    const today = getBeijingDate()
    const { page = 1, pageSize = 20, startDate = '', endDate = today } = request.query
    if (startDate > endDate || endDate > today) {
        return sendFailure(reply, 400, 'INVALID_REQUEST', '开始日期不能晚于结束日期，结束日期不能晚于今天')
    }
    const money = request.server.catalogStore!.getFund(fundCode)?.fundType?.includes('货币')
    const { history, source } = money ? { history: [], source: null } : await readNavHistory(request, fundCode)
    const rows = history.filter((item) => item.date >= startDate && item.date <= endDate).reverse()
    let status: FundNavHistoryResponse['status'] = rows.length ? 'ready' : 'empty'
    if (source === 'local') status = history.length ? 'stale' : 'unavailable'
    if (money) status = 'unsupported'
    const data: FundNavHistoryResponse = {
        fundCode, status, page, pageSize, total: rows.length,
        source: history.length ? source : null, items: rows.slice((page - 1) * pageSize, page * pageSize)
    }
    if (money) return success(data, '货币基金暂不提供单位净值明细')
    if (status === 'unavailable') return success(data, '暂时无法获取基金历史净值')
    return success(data, `已查询基金 ${fundCode} 的${status === 'stale' ? '本地' : ''}历史净值，共 ${rows.length} 条`)
}

export default navHistory
