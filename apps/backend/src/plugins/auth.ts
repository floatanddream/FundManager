import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import fp from 'fastify-plugin'
import type { AuthConfig } from '@fundmanager/contracts'
import { webOrigin } from '../auth/http.js'

declare module 'fastify' {
    interface FastifyInstance {
        authConfig: AuthConfig;    //启动时确定的公开认证配置(必填)

        accountOrigin: string | null;    //账号写入允许的站点，固定令牌模式为空(必填，可为空)
    }
}

/** 旧部署默认沿用固定令牌。未知配置阻止启动，避免错误回退到旧模式。 */
export default fp(async (fastify) => {
    const mode = process.env.FUND_AUTH_MODE ?? 'legacy'
    if (mode !== 'legacy' && mode !== 'account') throw new Error('FUND_AUTH_MODE 只允许 legacy 或 account')
    const config: AuthConfig = mode === 'legacy'
        ? { mode, allowRegistration: false }
        : { mode, allowRegistration: process.env.FUND_AUTH_ALLOW_REGISTRATION === 'true' }
    fastify.decorate<AuthConfig>('authConfig', config)
    fastify.decorate('accountOrigin', mode === 'account' ? webOrigin() : null)
    await fastify.register(cookie)
    await fastify.register(helmet)
})
