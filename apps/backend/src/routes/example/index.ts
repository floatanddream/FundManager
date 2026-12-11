import { success } from '../../response.js'
import { type FastifyPluginAsync } from 'fastify'

/** 注册开发示例路由，供 Fastify 自动加载。 */
const example: FastifyPluginAsync = async (fastify) => {
    fastify.get('/', getExample)
}

/**
 * 提供验证路由加载和统一响应格式的示例。
 *
 * @returns 包含固定示例字符串的成功响应
 */
async function getExample() {
    return success('this is an example', '已返回示例接口数据')
}

export default example
