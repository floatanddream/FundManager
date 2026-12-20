import type { FastifyRequest } from 'fastify'
import { fetchFundPerformance, toLocalFundPerformance } from './performance.js'

/** 净值明细与走势共享五分钟缓存，采集异常时仅返回本地已有的确认净值。 */
export async function readNavHistory(request: FastifyRequest, fundCode: string) {
    const collectorUrl = process.env.FUND_NAV_COLLECTOR_URL?.trim()
    if (collectorUrl) {
        try {
            const history = await fetchFundPerformance(collectorUrl, fundCode)
            return { history, source: 'collector' as const }
        } catch (error) {
            request.log.warn({ err: error, fundCode }, '基金历史净值读取失败，改用本地净值')
        }
    }
    const history = toLocalFundPerformance(request.server.ledgerStore!.getNavHistory(fundCode, '0001-01-01'))
    return { history, source: 'local' as const }
}

export const pointSchema = {
    type: 'object',
    required: ['date', 'nav', 'cumulativeNav', 'changePercent'],
    properties: {
        date: { type: 'string', format: 'date' },
        nav: { type: 'number' },
        cumulativeNav: { type: ['number', 'null'] },
        changePercent: { type: ['number', 'null'] }
    }
}
