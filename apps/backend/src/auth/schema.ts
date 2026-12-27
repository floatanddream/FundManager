import { responseSchema } from '../response.js'

const text = { type: 'string' }
const bool = { type: 'boolean' }
const username = { type: 'string', minLength: 1, maxLength: 128 }
const password = { type: 'string', minLength: 15, maxLength: 128 }
const nickname = { type: 'string', minLength: 1, maxLength: 32 }

// 公开响应仅序列化声明过的字段。
function fields(properties: Record<string, object>) {
    return {
        type: 'object',
        required: Object.keys(properties),
        properties,
        additionalProperties: false
    }
}

// 未声明字段直接拒绝，避免 Fastify 默认剔除客户端提交的账本编号后继续注册。
function input(properties: Record<string, object>, optional: string[] = []) {
    return {
        ...fields(properties),
        required: Object.keys(properties).filter(key => !optional.includes(key)),
        additionalProperties: { not: {} }
    }
}

const user = fields({ id: text, username: text, nickname: text })
const session = responseSchema(fields({ user, expiresAt: text }))
const empty = { response: { 200: responseSchema({ type: 'null' }) } }
const device = fields({
    id: text, clientType: text, deviceName: text, createdAt: text, lastSeenAt: text, expiresAt: text, isCurrent: bool
})

export const authSchemas = {
    config: { response: { 200: responseSchema(fields({ mode: text, allowRegistration: bool })) } },
    register: { body: input({ username, password, nickname }, ['nickname']), response: { 201: session } },
    login: { body: input({ username, password: text, rememberMe: bool }, ['rememberMe']), response: { 200: session } },
    me: { response: { 200: session } },
    profile: { body: input({ nickname }), response: { 200: responseSchema(user) } },
    password: { body: input({ currentPassword: text, newPassword: password }), ...empty },
    sessions: { response: { 200: responseSchema(fields({ sessions: { type: 'array', items: device } })) } },
    revoke: { params: fields({ id: text }), response: { 200: responseSchema(fields({ id: text })) } },
    logout: empty
}
