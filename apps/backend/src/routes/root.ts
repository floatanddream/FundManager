import { success } from '../response.js'
import { type FastifyPluginAsync } from 'fastify'

const root: FastifyPluginAsync = async (fastify) => {
    fastify.get('/', getServiceStatus)
}

async function getServiceStatus() {
    return success({ root: true }, 'FundManager 后端服务正在运行')
}

export default root
