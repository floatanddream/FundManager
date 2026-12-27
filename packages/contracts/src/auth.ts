export type AuthMode = AuthConfig['mode']

export type AuthClientType = 'web' | 'app'

export type AuthErrorCode = 'INVALID_REQUEST' | 'INVALID_CREDENTIALS' | 'AUTH_REQUIRED' | 'SESSION_EXPIRED'
    | 'SESSION_REVOKED' | 'ACCOUNT_DISABLED' | 'REGISTRATION_DISABLED' | 'SESSION_NOT_FOUND'
    | 'USERNAME_TAKEN' | 'LOGIN_RATE_LIMITED' | 'AUTH_MODE_DISABLED' | 'ORIGIN_FORBIDDEN'

export interface AuthUser {
    id: string;    //用户及账本编号(必填)

    username: string;    //登录用户名(必填)

    nickname: string;    //展示昵称(必填)
}

export interface AuthDevice {
    id: string;    //公开的会话管理编号(必填)

    clientType: AuthClientType;    //客户端类型(必填)

    deviceName: string;    //用于展示的设备名称(必填)

    createdAt: string;    //登录时间，UTC ISO 8601(必填)

    lastSeenAt: string;    //最近活动时间，UTC ISO 8601(必填)

    expiresAt: string;    //到期时间，UTC ISO 8601(必填)

    isCurrent: boolean;    //是否为发起请求的会话(必填)
}

export interface AuthSession {
    user: AuthUser;    //当前用户的公开资料(必填)

    expiresAt: string;    //当前会话到期时间，UTC ISO 8601(必填)
}

export type AuthConfig = {
    mode: 'legacy';    //固定令牌入口(必填)

    allowRegistration: false;    //旧模式不允许注册(必填)
} | {
    mode: 'account';    //账号登录入口(必填)

    allowRegistration: boolean;    //是否开放注册(必填)
}

export interface RegisterRequest {
    username: string;    //登录用户名(必填)

    password: string;    //保留原始输入的密码(必填)

    nickname?: string;    //省略时使用用户名(非必填)
}

export interface LoginRequest {
    username: string;    //登录用户名(必填)

    password: string;    //保留原始输入的密码(必填)

    rememberMe?: boolean;    //选中时有效期为 30 天，默认 7 天(非必填)
}

export interface UpdateProfileRequest {
    nickname: string;    //新的展示昵称(必填)
}

export interface ChangePasswordRequest {
    currentPassword: string;    //当前密码(必填)

    newPassword: string;    //新密码(必填)
}

export interface RevokeSessionParams {
    id: string;    //本人会话的公开管理编号(必填)
}

export type AuthConfigResponse = AuthConfig

export type AuthSessionResponse = AuthSession

export type UpdateProfileResponse = AuthUser

export interface AuthSessionsResponse {
    sessions: AuthDevice[];    //当前账号的有效设备会话(必填)
}

export interface RevokeSessionResponse {
    id: string;    //已撤销的会话管理编号(必填)
}
