import type { FastifyPluginAsync } from 'fastify'
import type { FundIndicesResponse } from '@fundmanager/contracts'
import { authenticateLedger } from '../ledger/http.js'
import { indices } from '../funds/indices.js'
import { responseSchema, success } from '../response.js'

const route: FastifyPluginAsync = async (fastify) => {
    fastify.get('/api/indices', {
        preHandler: authenticateLedger,
        schema: {
            response: { 200: responseSchema({
                type: 'object', required: ['items'], properties: {
                    items: { type: 'array', items: {
                        type: 'object', required: ['code', 'name'],
                        properties: { code: { type: 'string' }, name: { type: 'string' } }
                    } }
                }
            }) }
        }
    }, getIndices)
}

/**
 * 列出支持收益对比的参考指数，不触发行情采集。
 * @returns 包含指数代码和简称的目录
 * @remarks 需要账本认证，所有账本共用同一目录。
 */
async function getIndices() {
    return success<FundIndicesResponse>({ items: indices }, `已查询 ${indices.length} 个参考指数`)
}

export default route
