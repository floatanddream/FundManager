import { failure } from './response.js'
import { join } from 'node:path'
import AutoLoad, { AutoloadPluginOptions } from '@fastify/autoload'
import { FastifyPluginAsync, FastifyServerOptions } from 'fastify'

export interface AppOptions extends FastifyServerOptions, Partial<AutoloadPluginOptions> {

}
// Pass --options via CLI arguments in command to enable these options.
const options: AppOptions = {
}

/** 通过 Fastify 自动加载项目插件和路由，并为它们设置统一的错误响应。 */
const app: FastifyPluginAsync<AppOptions> = async (
  fastify,
  opts
): Promise<void> => {
    fastify.setNotFoundHandler((request, reply) => {
        return reply.code(404).send(failure('NOT_FOUND', `未找到匹配的 ${request.method} 接口，请检查请求路径和方法`))
    })

    fastify.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
        const status = error.statusCode ?? 500
        if (status >= 500) {
            request.log.error({ err: error }, '处理请求失败')
            const route = request.routeOptions.url ?? ''
            const operation = [request.method, route].filter(Boolean).join(' ')
            return reply.code(status).send(failure('INTERNAL_ERROR', `服务器未能处理 ${operation} 请求，请稍后重试`))
        }

        if (status === 415) {
            return reply.code(status).send(failure('HTTP_415', '请求内容类型不受支持，请使用 application/json'))
        }

        const msg = requestErrorMessage(error)
        return reply.code(status).send(failure(status === 400 ? 'INVALID_REQUEST' : 'HTTP_' + status, msg))
    })

  // Do not touch the following lines

  // This loads all plugins defined in plugins
  // those should be support plugins that are reused
  // through your application
  // eslint-disable-next-line no-void
  void fastify.register(AutoLoad, {
    dir: join(__dirname, 'plugins'),
    options: opts
  })

  // This loads all plugins defined in routes
  // define your routes in one of these
  // eslint-disable-next-line no-void
  void fastify.register(AutoLoad, {
    dir: join(__dirname, 'routes'),
    options: opts
  })
}

// 保留参数校验返回的字段原因，并为内容解析错误说明如何修正请求。
function requestErrorMessage(error: Error & { code?: string }): string {
    switch (error.code) {
        case 'FST_ERR_VALIDATION':
            return `请求参数校验失败：${error.message}`
        case 'FST_ERR_CTP_EMPTY_JSON_BODY':
            return 'JSON 请求体为空，请发送有效 JSON'
        case 'FST_ERR_CTP_INVALID_JSON_BODY':
            return 'JSON 请求体格式错误，请检查请求内容'
        default:
            return error.message
    }
}

export default app
export { app, options }
