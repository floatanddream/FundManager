import type { AuthSession } from '@fundmanager/contracts'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { sendFailure } from '../response.js'
import type { LoginDevice } from './sessions.js'

const cookieName = 'fund_session'
const messages = {
    AUTH_REQUIRED: '请先登录账号',
    SESSION_EXPIRED: '登录已过期，请重新登录',
    SESSION_REVOKED: '当前设备已退出，请重新登录',
    ACCOUNT_DISABLED: '当前账号已停用'
}

declare module 'fastify' {
    interface FastifyRequest {
        account?: AuthSession & { sessionId: string };    //通过会话验证后绑定的身份(非必填)
    }
}

/** 代理会改写 Host，按配置的 Web 站点核对来源。生产环境必须显式配置 HTTPS 来源。 */
export function webOrigin(): string {
    const production = process.env.NODE_ENV === 'production'
    const origin = process.env.FUND_WEB_ORIGIN ?? (production ? '' : 'http://localhost:3002')
    if (!URL.canParse(origin) || new URL(origin).origin !== origin || !/^https?:\/\//.test(origin)
        || (production && !origin.startsWith('https://'))) {
        throw new Error('FUND_WEB_ORIGIN 应为不含路径的完整站点来源，生产环境需要 HTTPS')
    }
    return origin
}

/** Cookie 会随浏览器请求发送，写操作必须来自启动时指定的站点。 */
export function trustedAccountRequest(request: FastifyRequest) {
    return request.method === 'GET' || request.method === 'HEAD' || request.headers.origin === request.server.accountOrigin
}

/** 仅使用固定的浏览器与系统名称作设备提示，不保存完整 User-Agent。 */
export function webDevice(request: FastifyRequest): LoginDevice {
    const agent = request.headers['user-agent'] ?? ''
    const system = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS'
        : /Windows/.test(agent) ? 'Windows' : /Macintosh/.test(agent) ? 'macOS' : /Linux/.test(agent) ? 'Linux' : ''
    const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox'
        : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : '浏览器'
    return { clientType: 'web', deviceName: system ? system + ' · ' + browser : browser }
}

/** 会话凭证仅随 Cookie 下发，不写入 JSON 或日志。 */
export function setSessionCookie(reply: FastifyReply, token: string, expiresAt: string) {
    reply.setCookie(cookieName, token, {
        httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', expires: new Date(expiresAt)
    })
}

/** 仅撤销当前浏览器所用的会话时清除凭证。 */
export function clearSessionCookie(reply: FastifyReply) {
    reply.clearCookie(cookieName, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' })
}

/** 仅接受服务端签发的会话，管理设备用的公开编号不能用于认证。 */
export async function requireAccount(request: FastifyRequest, reply: FastifyReply) {
    const token = request.cookies[cookieName]
    if (!token) return sendFailure(reply, 401, 'AUTH_REQUIRED', messages.AUTH_REQUIRED)
    const result = request.server.authStore!.sessions.resolve(token)
    if (result.error) {
        const code = result.error
        return sendFailure(reply, code === 'ACCOUNT_DISABLED' ? 403 : 401, code, messages[code])
    }
    request.account = { ...result.session, sessionId: result.sessionId }
}
