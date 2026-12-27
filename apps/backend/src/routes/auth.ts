import type {
    ChangePasswordRequest, LoginRequest, RegisterRequest, RevokeSessionParams, UpdateProfileRequest
} from '@fundmanager/contracts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { closeAlertSession } from '../alerts/connections.js'
import { clearSessionCookie, requireAccount, setSessionCookie, trustedAccountRequest, webDevice } from '../auth/http.js'
import { authSchemas as schema } from '../auth/schema.js'
import { sendFailure, success } from '../response.js'

const prefix = '/api/auth'

/** 认证接口单独处理来源、限流和错误，避免将请求内容带入日志。 */
export default async function authRoutes(app: FastifyInstance) {
    app.addHook('onRoute', route => {
        route.logLevel = 'silent'
        route.bodyLimit = 8192
    })
    app.addHook('onRequest', async (request, reply) => {
        reply.header('Cache-Control', 'no-store')
        if (request.routeOptions.url === prefix + '/config') return
        if (app.accountOrigin === null) return sendFailure(reply, 403, 'AUTH_MODE_DISABLED', '当前使用固定令牌，账号入口未开放')
        if (!trustedAccountRequest(request)) {
            return sendFailure(reply, 403, 'ORIGIN_FORBIDDEN', '账号操作的请求来源不受信任')
        }
        if (!app.authStore) return sendFailure(reply, 503, 'AUTH_NOT_CONFIGURED', '账号存储尚未配置')
    })
    app.setErrorHandler<{ statusCode?: number }>((error, request, reply) => {
        const status = error.statusCode ?? 500
        if (status === 429) {
            const action = request.routeOptions.url === prefix + '/register' ? '注册' : '登录'
            return sendFailure(reply, 429, 'LOGIN_RATE_LIMITED', action + '请求过于频繁，请稍后再试')
        }
        if (status < 500) return sendFailure(reply, status, 'INVALID_REQUEST', '账号请求格式或字段不符合要求')
        app.log.error({ route: request.routeOptions.url, requestId: request.id }, '处理账号请求失败')
        return sendFailure(reply, 500, 'INTERNAL_ERROR', '无法完成账号操作，请稍后再试')
    })
    await app.register(rateLimit, { global: false })
    const access = { preHandler: requireAccount }
    app.get(prefix + '/config', { schema: schema.config }, readConfig)
    app.post<{ Body: RegisterRequest }>(prefix + '/register', {
        schema: schema.register, config: { rateLimit: { max: 5, timeWindow: '1 minute' } }
    }, register)
    app.post<{ Body: LoginRequest }>(prefix + '/login', {
        schema: schema.login, config: { rateLimit: { max: 10, timeWindow: '1 minute' } }
    }, login)
    app.get(prefix + '/me', { ...access, schema: schema.me }, readMe)
    app.patch<{ Body: UpdateProfileRequest }>(prefix + '/profile', { ...access, schema: schema.profile }, updateProfile)
    app.patch<{ Body: ChangePasswordRequest }>(prefix + '/password', { ...access, schema: schema.password }, changePassword)
    app.get(prefix + '/sessions', { ...access, schema: schema.sessions }, listSessions)
    app.delete<{ Params: RevokeSessionParams }>(prefix + '/sessions/:id', { ...access, schema: schema.revoke }, revokeSession)
    app.post(prefix + '/logout', { ...access, schema: schema.logout }, logout)
    app.post(prefix + '/logout-all', { ...access, schema: schema.logout }, logoutAll)
}

/**
 * 供 Web 选择固定令牌入口或账号登录页。
 * @param request 读取当前服务启动时的认证模式
 * @returns 公开模式和注册开关
 */
async function readConfig(request: FastifyRequest) {
    return success(request.server.authConfig, '已读取登录方式与注册设置')
}

/**
 * 开放注册时建立新账号及空账本。
 * @param request 用户名、密码及可选昵称
 * @param reply 写入首个会话 Cookie
 * @returns 新用户公开资料和到期时间
 * @remarks 用户编号由服务端生成，不能通过注册认领旧账本。
 */
async function register(request: FastifyRequest<{ Body: RegisterRequest }>, reply: FastifyReply) {
    if (!request.server.authConfig.allowRegistration) {
        return sendFailure(reply, 403, 'REGISTRATION_DISABLED', '当前未开放账号注册')
    }
    const result = await request.server.authStore!.register(request.body, webDevice(request))
    if ('error' in result) {
        if (result.error === 'USERNAME_TAKEN') return sendFailure(reply, 409, result.error, '该用户名已被注册')
        return sendFailure(reply, 400, result.error, '请检查用户名、昵称和密码是否符合注册要求')
    }
    setSessionCookie(reply, result.token, result.session.expiresAt)
    reply.code(201)
    return success(result.session, '已创建账号和空账本并登录', 201)
}

/**
 * 为当前设备验证账号密码并建立独立会话。
 * @param request 登录凭证及记住我选项
 * @param reply 写入 HttpOnly Cookie
 * @returns 用户公开资料和到期时间
 * @remarks 账号不存在、已停用或密码错误时返回相同提示。
 */
async function login(request: FastifyRequest<{ Body: LoginRequest }>, reply: FastifyReply) {
    const result = await request.server.authStore!.login(request.body, webDevice(request))
    if ('error' in result) return sendFailure(reply, 401, result.error, '用户名或密码错误')
    setSessionCookie(reply, result.token, result.session.expiresAt)
    return success(result.session, '账号登录成功')
}

/**
 * 页面刷新时恢复当前账号身份。
 * @param request 已通过 Cookie 认证的请求
 * @returns 最新用户资料和会话到期时间
 * @remarks 不延长原会话期限。
 */
async function readMe(request: FastifyRequest) {
    const { user, expiresAt } = request.account!
    return success({ user, expiresAt }, '已读取当前登录账号')
}

/**
 * 更新账号展示名称。
 * @param request 新昵称和已认证身份
 * @param reply 昵称无效时返回参数错误
 * @returns 更新后的用户公开资料
 * @remarks 仅修改本人昵称，保留现有登录状态。
 */
async function updateProfile(request: FastifyRequest<{ Body: UpdateProfileRequest }>, reply: FastifyReply) {
    const result = request.server.authStore!.updateNickname(request.account!.user.id, request.body.nickname)
    if ('error' in result) {
        if (result.error === 'ACCOUNT_DISABLED') return sendFailure(reply, 403, result.error, '当前账号已停用')
        return sendFailure(reply, 400, result.error, '昵称不能为空')
    }
    return success(result, '已更新账号昵称')
}

/**
 * 验证原密码后更换登录密码。
 * @param request 已登录用户的原密码与新密码
 * @param reply 成功后清除当前 Cookie
 * @returns 改密结果
 * @remarks 成功时撤销本人全部会话，原密码错误时保留当前会话。
 */
async function changePassword(request: FastifyRequest<{ Body: ChangePasswordRequest }>, reply: FastifyReply) {
    const result = await request.server.authStore!.changePassword(request.account!.user.id, request.body)
    if (result?.error === 'INVALID_CREDENTIALS') return sendFailure(reply, 401, result.error, '原密码错误')
    if (result) return sendFailure(reply, 400, result.error, '新密码必须符合长度要求且与原密码不同')
    if (request.server.ledgerStore) closeAlertSession(request.server.ledgerStore, request.account!.user.id)
    clearSessionCookie(reply)
    return success(null, '已修改密码并退出所有设备，请重新登录')
}

/**
 * 供用户查看仍可访问账号的设备。
 * @param request 已认证的用户和当前会话
 * @returns 有效设备列表及当前会话标记
 * @remarks 只返回本人设备的公开管理信息。
 */
async function listSessions(request: FastifyRequest) {
    const { user, sessionId } = request.account!
    const sessions = request.server.authStore!.sessions.list(user.id, sessionId)
    return success({ sessions }, '已读取当前账号的登录设备')
}

/**
 * 退出本人指定的登录设备。
 * @param request 路径中的公开会话编号
 * @param reply 退出当前设备时清除 Cookie
 * @returns 已撤销的会话编号
 * @remarks 其他账号的会话和不存在的会话统一返回 404。
 */
async function revokeSession(request: FastifyRequest<{ Params: RevokeSessionParams }>, reply: FastifyReply) {
    const { id } = request.params
    const { user, sessionId } = request.account!
    if (!request.server.authStore!.sessions.revoke(user.id, id)) {
        return sendFailure(reply, 404, 'SESSION_NOT_FOUND', '未找到该账号的有效设备会话')
    }
    if (request.server.ledgerStore) closeAlertSession(request.server.ledgerStore, user.id, id)
    if (sessionId === id) clearSessionCookie(reply)
    return success({ id }, '已退出指定设备')
}

/**
 * 退出当前浏览器，共用该 Cookie 的标签页一同退出。
 * @param request 当前认证会话
 * @param reply 清除当前浏览器的 Cookie
 * @returns 当前会话退出结果
 * @remarks 保留同一账号的其他会话。
 */
async function logout(request: FastifyRequest, reply: FastifyReply) {
    const { user, sessionId } = request.account!
    request.server.authStore!.sessions.revoke(user.id, sessionId)
    if (request.server.ledgerStore) closeAlertSession(request.server.ledgerStore, user.id, sessionId)
    clearSessionCookie(reply)
    return success(null, '当前设备已退出登录')
}

/**
 * 退出当前账号所有设备。
 * @param request 当前认证身份
 * @param reply 清除当前浏览器的 Cookie
 * @returns 全部会话退出结果
 * @remarks 已发给其他设备的 Cookie 将无法继续通过认证。
 */
async function logoutAll(request: FastifyRequest, reply: FastifyReply) {
    request.server.authStore!.sessions.revokeAll(request.account!.user.id)
    if (request.server.ledgerStore) closeAlertSession(request.server.ledgerStore, request.account!.user.id)
    clearSessionCookie(reply)
    return success(null, '已退出当前账号的所有设备')
}
