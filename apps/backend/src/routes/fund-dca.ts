import type { FundDcaRequest, FundDcaResponse } from '@fundmanager/contracts'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { checkHistoryAccess, fundParams, type FundHistoryRequest } from '../funds/history-schema.js'
import { simulateFundDca } from '../funds/dca-simulation.js'
import { getBeijingDate } from '../funds/trading-calendar.js'
import { readNavHistory } from '../funds/public-nav.js'
import { responseSchema, sendFailure, success } from '../response.js'

interface DcaHttpRequest extends FundHistoryRequest {
    Body: FundDcaRequest    //计划参数(必填)
}

/** 历史定投计算接口，只读公开基金数据，不创建账本交易。 */
const fundDca: FastifyPluginAsync = async (fastify) => {
    fastify.post<DcaHttpRequest>('/api/funds/:fundCode/dca/simulate', {
        preHandler: checkHistoryAccess,
        schema: {
            params: fundParams,
            body: {
                type: 'object', required: ['startDate', 'endDate', 'frequency', 'amount', 'feeRate', 'dividendMode'],
                properties: {
                    startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' },
                    frequency: { type: 'string', enum: ['day', 'week', 'month'] },
                    amount: { type: 'number', minimum: 0.01, maximum: 100000000 },
                    feeRate: { type: 'number', minimum: 0, maximum: 0.1 },
                    dividendMode: { type: 'string', enum: ['cash', 'reinvest'] },
                }
            },
            response: { 200: responseSchema({
                type: 'object',
                required: [
                    'fundCode', 'status', 'invested', 'value', 'dividends', 'receivable', 'profit', 'returnPercent',
                    'xirrPercent', 'actualContributions', 'skippedPeriods', 'points', 'warnings'
                ],
                properties: {
                    fundCode: { type: 'string' }, status: { type: 'string', enum: ['ready', 'partial', 'unavailable'] },
                    invested: { type: 'number' }, value: { type: 'number' }, dividends: { type: 'number' },
                    receivable: { type: 'number' }, profit: { type: 'number' },
                    returnPercent: { type: 'number' }, xirrPercent: { type: ['number', 'null'] },
                    actualContributions: { type: 'integer' }, skippedPeriods: { type: 'integer' },
                    points: { type: 'array', items: {
                        type: 'object', required: ['date', 'invested', 'value'], properties: {
                            date: { type: 'string', format: 'date' }, invested: { type: 'number' }, value: { type: 'number' }
                        }
                    } },
                    warnings: { type: 'array', items: { type: 'string' } }
                }
            }) }
        }
    }, postFundDca)
}

/**
 * 在指定历史区间按计划模拟定投并计算现金流年化收益。
 * @param request 基金代码、首尾日期、频率、单次金额、费率和分红方式
 * @param reply 无效日期、基金类型或历史数据不可用时返回具体原因
 * @returns 模拟投入、市值走势、收益和数据限制
 * @remarks 需要账本认证，仅更新公告缓存，不新增或修改交易。
 */
async function postFundDca(request: FastifyRequest<DcaHttpRequest>, reply: FastifyReply) {
    const { startDate, endDate } = request.body
    const { fundCode } = request.params
    if (startDate > endDate || endDate > getBeijingDate()) {
        return sendFailure(reply, 400, 'INVALID_REQUEST', '请选择有效的起止日期，结束日期不能晚于今天')
    }
    const catalog = request.server.catalogStore!
    if (catalog.getFund(fundCode)?.fundType?.includes('货币')) {
        return sendFailure(reply, 400, 'UNSUPPORTED_FUND', '货币基金暂不支持历史定投测算')
    }
    const { source, history } = await readNavHistory(request, fundCode)
    if (source === 'local') return sendFailure(reply, 503, 'NAV_UNAVAILABLE', '定投测算需要完整历史净值，请稍后重试')
    const events = await request.server.fundHistory!.getEvents(fundCode)
    if (!events) return sendFailure(reply, 503, 'EVENTS_UNAVAILABLE', '暂时无法核对分红与折算公告，请稍后重试')
    const data: FundDcaResponse = simulateFundDca(fundCode, request.body, history, events.dividends, events.splits)
    if (data.status === 'unavailable') return success(data, '所选区间没有可用于定投的历史净值')
    if (catalog.getState('events:' + fundCode)?.lastError) {
        data.status = 'partial'
        data.warnings.push('公告更新失败，使用已保存的分红和折算记录。')
    }
    return success(data, `基金 ${fundCode} 定投测算完成，共执行 ${data.actualContributions} 期`)
}

export default fundDca
