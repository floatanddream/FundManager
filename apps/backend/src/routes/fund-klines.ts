import type { FundKlinesResponse, FundPerformanceQuery } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { checkHistoryAccess, fundParams, historyFields, type FundHistoryRequest } from '../funds/history-schema.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { aggregateBars } from '../funds/klines.js'
import { getRangeStart, resolveTrendRange } from '../ledger/profit-trend.js'
import { responseSchema, sendFailure, success } from '../response.js'

type KlineRequest = FundHistoryRequest & { Querystring: FundPerformanceQuery }

const price = { type: 'number' }
const nullable = { type: ['number', 'null'] }
const klines: FastifyPluginAsync = async (fastify) => {
    fastify.get<KlineRequest>('/api/funds/:fundCode/klines', {
        preHandler: checkHistoryAccess,
        schema: {
            params: fundParams,
            querystring: {
                type: 'object',
                properties: {
                    period: { type: 'string', enum: ['1w', '1m', '3m', '6m', '1y', '3y', 'all', 'custom'], default: '1y' },
                    interval: { type: 'string', enum: ['day', 'week', 'month', 'year'], default: 'day' },
                    startDate: { type: 'string', format: 'date' },
                    endDate: { type: 'string', format: 'date' }
                }
            },
            response: { 200: responseSchema({
                type: 'object',
                required: ['fundCode', 'status', 'source', 'market', 'adjust', 'interval', 'bars'],
                properties: {
                    ...historyFields,
                    market: { type: ['string', 'null'] }, source: { type: ['string', 'null'] },
                    adjust: { type: 'string' }, interval: { type: 'string' },
                    bars: { type: 'array', items: {
                        type: 'object', required: ['date', 'open', 'high', 'low', 'close', 'volumeLots', 'amount'],
                        properties: {
                            date: { type: 'string', format: 'date' }, open: price, high: price, low: price, close: price,
                            volumeLots: nullable, amount: nullable
                        }
                    } }
                }
            }) }
        }
    }, getKlines)
}

/**
 * 按选定区间聚合场内 ETF 成交日线，保留区间首尾的不完整周期。
 * @param request 基金代码、预设或自定义日期区间及周期
 * @param reply 日期范围错误时返回 400
 * @returns 按交易日升序的不复权 K 线、市场与实际来源
 * @remarks 需要账本认证，仅对交易所名单中的 ETF 按需刷新日线。
 */
async function getKlines(request: FastifyRequest<KlineRequest>, reply: FastifyReply) {
    const { fundCode } = request.params
    const { period, interval } = request.query
    const range = resolveTrendRange(request.query, getBeijingDate())
    if (!range) return sendFailure(reply, 400, 'INVALID_REQUEST', '请选择有效的起止日期，结束日期不能晚于今天')
    const catalog = request.server.catalogStore!
    const history = request.server.fundHistory!
    const market = catalog.getEtfMarket(fundCode)
    const data: FundKlinesResponse = { fundCode, interval, market, adjust: 'none', source: null, status: 'unavailable', bars: [] }
    if (!market) {
        if (!catalog.getState('etfs')?.lastSuccessAt) return success(data, '交易所 ETF 名单暂不可用')
        data.status = 'unsupported'
        return success(data, `基金 ${fundCode} 不支持场内 ETF 成交 K 线`)
    }
    const rows = await history.getDailyBars(fundCode)
    if (!rows?.length) return success(data, `暂时无法获取基金 ${fundCode} 的成交日线`)
    const start = period === 'custom' ? range.start : getRangeStart(period, rows[rows.length - 1].date)
    data.source = history.getBarSource(fundCode)
    data.bars = aggregateBars(rows.filter((row) => row.date >= start && row.date <= range.end), interval)
    if (catalog.getState('klines:' + fundCode)?.lastError) {
        data.status = 'stale'
        return success(data, '行情更新失败，已返回上次保存的 ETF 成交行情')
    }
    data.status = data.bars.length ? 'ready' : 'empty'
    const label = { day: '日', week: '周', month: '月', year: '年' }[interval]
    return success(data, `已查询基金 ${fundCode} 的${label} K 线，共 ${data.bars.length} 根`)
}

export default klines
