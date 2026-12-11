import { success } from '../../response.js'
import { type FastifyPluginAsync } from 'fastify'

const example: FastifyPluginAsync = async (fastify) => {
    fastify.get('/', getExample)
}

async function getExample() {
    return success('this is an example', '已返回示例接口数据')
}

export default example
