import type {
    AuthConfig, AuthSession, AuthSessionsResponse, AuthUser, ChangePasswordRequest, LoginRequest,
    RegisterRequest, RevokeSessionResponse, UpdateProfileRequest,
} from '@fundmanager/contracts'
import { requestJson } from './client'

/** 首次进入应用时读取公开配置，不依赖已有账本。 */
export function getAuthConfig(signal: AbortSignal) {
    return requestJson<AuthConfig>('/api/auth/config', null, { signal })
}

/** 仅根据浏览器附带的 Cookie 恢复账号。 */
export function getMe(signal: AbortSignal) {
    return requestJson<AuthSession>('/api/auth/me', null, { signal }, false)
}

/** 登录成功后服务端设置 Cookie，响应仅包含公开资料和到期时间。 */
export function login(input: LoginRequest) {
    return requestJson<AuthSession>('/api/auth/login', null, { method: 'POST', body: JSON.stringify(input) })
}

/** 新账号自动进入普通会话，确认密码不提交。 */
export function register(input: RegisterRequest) {
    return requestJson<AuthSession>('/api/auth/register', null, { method: 'POST', body: JSON.stringify(input) })
}

/** 仅提交可修改的昵称。 */
export function updateProfile(session: AbortSignal, input: UpdateProfileRequest) {
    return requestJson<AuthUser>('/api/auth/profile', session, { method: 'PATCH', body: JSON.stringify(input) })
}

/** 修改成功后所有设备的会话均失效。 */
export function changePassword(session: AbortSignal, input: ChangePasswordRequest) {
    return requestJson<null>('/api/auth/password', session, { method: 'PATCH', body: JSON.stringify(input) })
}

/** 返回当前用户全部有效会话，当前设备由服务端标记。 */
export async function getDevices(session: AbortSignal, signal: AbortSignal) {
    return (await requestJson<AuthSessionsResponse>('/api/auth/sessions', session, { signal })).sessions
}

/** 仅使用设备列表返回的公开会话编号。 */
export function revokeDevice(session: AbortSignal, id: string) {
    return requestJson<RevokeSessionResponse>('/api/auth/sessions/' + encodeURIComponent(id), session, { method: 'DELETE' })
}

/** 默认退出当前设备，明确指定全部时撤销所有设备。 */
export function logout(session: AbortSignal, all: boolean) {
    return requestJson<null>(all ? '/api/auth/logout-all' : '/api/auth/logout', session, { method: 'POST' })
}
