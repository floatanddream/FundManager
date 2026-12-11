import { success } from '../response.js'
import { type FastifyPluginAsync } from 'fastify'

/** 注册无需账本认证的 HTTP 状态入口。 */
const root: FastifyPluginAsync = async (fastify) => {
    fastify.get('/', getServiceStatus)
}

/**
 * 返回后端 HTTP 服务的运行状态。
 *
 * @remarks 仅检查路由是否可达，适合本机启动或部署后的连通性检查。
 * @returns 带有服务运行提示的状态响应
 */
async function getServiceStatus() {
    return success({ root: true }, 'FundManager 后端服务正在运行')
}

export default root
