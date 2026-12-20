import type { FundEventsResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { checkHistoryAccess, fundParams, historyFields, type FundHistoryRequest } from '../funds/history-schema.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { responseSchema, success } from '../response.js'

const date = { type: 'string', format: 'date' }
const events: FastifyPluginAsync = async (fastify) => {
    fastify.get<FundHistoryRequest>('/api/funds/:fundCode/events', {
        preHandler: checkHistoryAccess,
        schema: {
            params: fundParams,
            response: { 200: responseSchema({
                type: 'object',
                required: ['fundCode', 'status', 'dividends', 'splits', 'updatedAt'],
                properties: {
                    ...historyFields,
                    updatedAt: { type: ['string', 'null'] },
                    dividends: { type: 'array', items: {
                        type: 'object',
                        required: ['recordDate', 'exDate', 'paymentDate', 'cashPerShare', 'status'],
                        properties: {
                            recordDate: date, exDate: date, paymentDate: { type: ['string', 'null'] },
                            cashPerShare: { type: 'number' }, status: { type: 'string', enum: ['upcoming', 'exDividend', 'paid'] }
                        }
                    } },
                    splits: { type: 'array', items: {
                        type: 'object', required: ['date', 'kind', 'ratio'],
                        properties: { date, kind: { type: 'string' }, ratio: { type: 'string' } }
                    } }
                }
            }) }
        }
    }, getEvents)
}

/**
 * 查询公开分红和折算，按北京时间和公告日期标记分红进度。
 * @param request 已认证的查询请求及基金代码
 * @returns 除息日和折算日分别倒序排列的公告，附最近成功采集时间
 * @remarks 可刷新公共缓存，不创建个人分红交易，paid 仅代表已到公告发放日。
 */
async function getEvents(request: FastifyRequest<FundHistoryRequest>) {
    const { fundCode } = request.params
    const events = await request.server.fundHistory!.getEvents(fundCode)
    const state = request.server.catalogStore!.getState('events:' + fundCode)
    const today = getBeijingDate()
    const dividends: FundEventsResponse['dividends'] = (events?.dividends ?? [])
        .sort((a, b) => b.exDate.localeCompare(a.exDate))
        .map((row) => ({
            ...row,
            status: row.exDate > today ? 'upcoming' : row.paymentDate && row.paymentDate <= today ? 'paid' : 'exDividend'
        }))
    const splits = (events?.splits ?? []).sort((a, b) => b.date.localeCompare(a.date))
    const status = !events ? 'unavailable' : state?.lastError ? 'stale' : dividends.length || splits.length ? 'ready' : 'empty'
    const data: FundEventsResponse = { fundCode, status, dividends, splits, updatedAt: state?.lastSuccessAt ?? null }
    if (!events) return success(data, `暂时无法获取基金 ${fundCode} 的分红与折算公告`)
    if (status === 'stale') return success(data, '公告更新失败，已返回上次保存的分红与折算记录')
    return success(data, `基金 ${fundCode} 共查询到 ${dividends.length} 条分红和 ${splits.length} 条折算记录`)
}

export default events
