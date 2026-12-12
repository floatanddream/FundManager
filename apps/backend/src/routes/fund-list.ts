import type { FundListQuery } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { calculatePositions } from '../ledger/calculations.js'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { responseSchema, success } from '../response.js'

const string = { type: 'string' }
const integer = { type: 'integer' }
const nullableNumber = { type: ['number', 'null'] }
const tags = { type: 'array', items: { type: 'string', pattern: '^BK[0-9]{6}$' } }
const querystring = {
    type: 'object',
    properties: {
        keyword: { type: 'string', maxLength: 100 },
        types: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 100 } },
        industries: tags,
        concepts: tags,
        heldOnly: { type: 'boolean' },
        sortBy: { type: 'string', enum: ['fundCode', 'nav', 'dailyChangePercent'] },
        order: { type: 'string', enum: ['asc', 'desc'] },
        page: { type: 'integer', minimum: 1, maximum: 1000000 },
        pageSize: { type: 'integer', enum: [20, 50, 100] }
    }
}

function fields(properties: Record<string, object>) {
    return { type: 'object', properties, required: Object.keys(properties) }
}

const tagOptions = { type: 'array', items: fields({ tagCode: string, tagName: string }) }
const filters = fields({ types: { type: 'array', items: string }, industries: tagOptions, concepts: tagOptions })
const item = fields({
    fundCode: string,
    fundName: string,
    fundType: string,
    nav: nullableNumber,
    navDate: { type: ['string', 'null'] },
    dailyChangePercent: nullableNumber,
    isHeld: { type: 'boolean' }
})
const list = fields({ items: { type: 'array', items: item }, total: integer, page: integer, pageSize: integer })

/** 基金市场查询沿用账本认证，两个接口均不触发远程采集。 */
const fundList: FastifyPluginAsync = async (fastify) => {
    fastify.get<{ Querystring: FundListQuery }>('/api/funds', {
        preHandler: authenticateLedger,
        schema: { querystring, response: { 200: responseSchema(list) } }
    }, getFundList)
    fastify.get('/api/funds/filters', {
        preHandler: authenticateLedger,
        schema: { response: { 200: responseSchema(filters) } }
    }, getFundFilters)
}

/**
 * 搜索本地基金目录并标注当前账本的持有状态。
 * @param request 包含关键词、多选项、持有条件、排序和分页参数
 * @param reply 账本未配置时返回错误响应
 * @returns 匹配总数及当前页的基金、最新净值和涨跌幅
 * @remarks 要求账本认证，已清仓和作废的交易不计入持有。
 */
async function getFundList(request: FastifyRequest<{ Querystring: FundListQuery }>, reply: FastifyReply) {
    const { catalogStore, ledgerStore } = request.server
    if (!catalogStore || !ledgerStore || !request.ledgerUserId) return ledgerNotConfigured(reply)
    const trades = ledgerStore.listTrades(request.ledgerUserId).filter((trade) => !trade.voided)
    const positions = calculatePositions(trades, new Map())
    const held = new Set(positions.filter((position) => position.shares > 0).map((position) => position.fundCode))
    const data = catalogStore.search(request.query, held)
    return success(data, `共匹配 ${data.total} 只基金，已读取第 ${data.page} 页`)
}

/**
 * 提供全市场基金筛选菜单所需的选项。
 * @param request 已完成账本认证的请求
 * @param reply 本地目录未配置时返回错误响应
 * @returns 基金类型和按行业、概念分组的主题选项
 * @remarks 仅认证后可读，选项不受当前账本持仓限制。
 */
async function getFundFilters(request: FastifyRequest, reply: FastifyReply) {
    const { catalogStore } = request.server
    if (!catalogStore) return ledgerNotConfigured(reply)
    return success(catalogStore.filters(), '已读取基金类型、行业和概念筛选项')
}

export default fundList
