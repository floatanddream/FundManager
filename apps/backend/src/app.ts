import { failure } from './response.js'
import { join } from 'node:path'
import AutoLoad, { AutoloadPluginOptions } from '@fastify/autoload'
import { FastifyPluginAsync, FastifyServerOptions } from 'fastify'

export interface AppOptions extends FastifyServerOptions, Partial<AutoloadPluginOptions> {

}
// Pass --options via CLI arguments in command to enable these options.
const options: AppOptions = {
}

const app: FastifyPluginAsync<AppOptions> = async (
  fastify,
  opts
): Promise<void> => {
    fastify.setNotFoundHandler((_request, reply) => {
        return reply.code(404).send(failure('NOT_FOUND', '接口不存在'))
    })

    fastify.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
        const status = error.statusCode ?? 500
        if (status >= 500) {
            request.log.error({ err: error }, '处理请求失败')
            return reply.code(status).send(failure('INTERNAL_ERROR', '服务处理请求失败'))
        }

        return reply.code(status).send(failure(status === 400 ? 'INVALID_REQUEST' : 'HTTP_' + status, error.message))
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

export default app
export { app, options }
