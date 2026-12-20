import type { FastifyReply, FastifyRequest } from 'fastify'
import { authenticateLedger, ledgerNotConfigured } from '../ledger/http.js'
import { sendFailure } from '../response.js'

export interface FundHistoryRequest {
    Params: { fundCode: string }    //六位基金代码(必填)
}

export const fundParams = {
    type: 'object', required: ['fundCode'], properties: { fundCode: { type: 'string', pattern: '^[0-9]{6}$' } }
}

export const historyFields = {
    fundCode: { type: 'string' },
    status: { type: 'string', enum: ['ready', 'stale', 'empty', 'unsupported', 'unavailable'] }
}

/** 只允许查询当前目录内的基金，避免任意代码触发外部采集。 */
export async function checkHistoryAccess(request: FastifyRequest<FundHistoryRequest>, reply: FastifyReply) {
    await authenticateLedger(request, reply)
    if (reply.sent) return
    const { catalogStore, ledgerStore, fundHistory } = request.server
    if (!catalogStore || !ledgerStore || !fundHistory || !request.ledgerUserId) return ledgerNotConfigured(reply)
    const { fundCode } = request.params
    if (!catalogStore.getFund(fundCode)) return sendFailure(reply, 404, 'FUND_NOT_FOUND', '未找到基金 ' + fundCode)
}
