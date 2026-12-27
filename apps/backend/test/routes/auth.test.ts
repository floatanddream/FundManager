import type { AuthDevice } from '@fundmanager/contracts'
import { afterEach, expect, test, vi } from 'vitest'
import { build } from '../helper'

const origin = 'https://fund.example'
const credentials = { username: 'funduser', password: 'first sample password' }

afterEach(() => {
    vi.unstubAllEnvs()
})

async function setup(allow = true) {
    vi.stubEnv('FUND_AUTH_MODE', 'account')
    vi.stubEnv('FUND_AUTH_ALLOW_REGISTRATION', String(allow))
    vi.stubEnv('FUND_WEB_ORIGIN', origin)
    vi.stubEnv('NODE_ENV', 'production')
    const app = await build()

    return async function call(path: string, method: 'POST' | 'GET' | 'PATCH' | 'DELETE', cookie = '', payload?: object, source = origin) {
        const reply = await app.inject({ method, url: '/api/auth/' + path, headers: { cookie, origin: source }, payload })
        const body = reply.json()
        expect(body.code).toBe(reply.statusCode)
        expect(reply.headers['cache-control']).toBe('no-store')
        return { ...body, cookie: reply.headers['set-cookie']?.toString().split(';')[0], headers: reply.headers }
    }
}

test('旧模式保持固定令牌入口，账号模式下关闭注册仍可访问登录接口', async () => {
    vi.stubEnv('FUND_AUTH_MODE', 'legacy')
    vi.stubEnv('FUND_AUTH_ALLOW_REGISTRATION', 'true')
    const legacy = await build()
    expect((await legacy.inject('/api/auth/config')).json().data).toEqual({ mode: 'legacy', allowRegistration: false })
    const call = await setup(false)
    expect((await call('config', 'GET')).data).toEqual({ mode: 'account', allowRegistration: false })
    expect((await call('register', 'POST', '', credentials)).errorCode).toBe('REGISTRATION_DISABLED')
    expect((await call('login', 'POST', '', credentials)).errorCode).toBe('INVALID_CREDENTIALS')
})

test('注册只创建本人账号，Cookie 恢复资料，拒绝跨站修改和重复注册', async () => {
    const call = await setup()
    const created = await call('register', 'POST', '', credentials)
    expect(created.code).toBe(201)
    const header = created.headers['set-cookie']
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(header).toContain(flag)
    expect(created.headers['x-content-type-options']).toBe('nosniff')
    expect(created.data).toEqual({
        user: { id: expect.any(String), username: credentials.username, nickname: credentials.username },
        expiresAt: expect.any(String)
    })
    expect((await call('register', 'POST', '', credentials)).code).toBe(409)
    expect((await call('register', 'POST', '', { ...credentials, userId: 'other' })).code).toBe(400)
    const nickname = { nickname: '我的昵称' }
    expect((await call('profile', 'PATCH', created.cookie, nickname, 'https://other.example')).code).toBe(403)
    expect((await call('profile', 'PATCH', created.cookie, nickname)).data.nickname).toBe('我的昵称')
    expect((await call('me', 'GET', created.cookie)).data.user.nickname).toBe('我的昵称')
})

test('用户只能退出自己的设备，当前退出与全部退出范围不同', async () => {
    const call = await setup()
    const a = (await call('register', 'POST', '', credentials)).cookie
    const b = (await call('login', 'POST', '', { ...credentials, rememberMe: true })).cookie
    const other = (await call('register', 'POST', '', { ...credentials, username: 'second' })).cookie
    const devices: AuthDevice[] = (await call('sessions', 'GET', a)).data.sessions
    expect(devices).toHaveLength(2)
    const target = devices.find(item => !item.isCurrent)!
    expect((await call('sessions/' + target.id, 'DELETE', other)).code).toBe(404)
    expect((await call('sessions/' + target.id, 'DELETE', a)).data.id).toBe(target.id)
    expect((await call('me', 'GET', b)).errorCode).toBe('SESSION_REVOKED')
    const next = (await call('login', 'POST', '', credentials)).cookie
    expect((await call('logout', 'POST', a)).cookie).toBe('fund_session=')
    expect((await call('me', 'GET', a)).code).toBe(401)
    expect((await call('logout-all', 'POST', next)).code).toBe(200)
    expect((await call('me', 'GET', next)).code).toBe(401)
    expect((await call('me', 'GET', other)).code).toBe(200)
})

test('原密码错误保留当前会话，改密成功后两台设备都要重新登录', async () => {
    const call = await setup()
    const a = (await call('register', 'POST', '', credentials)).cookie
    const b = (await call('login', 'POST', '', credentials)).cookie
    const newPassword = 'updated sample password'
    expect((await call('password', 'PATCH', a, { currentPassword: 'wrong', newPassword })).errorCode).toBe('INVALID_CREDENTIALS')
    expect((await call('password', 'PATCH', a, { currentPassword: credentials.password, newPassword })).code).toBe(200)
    for (const cookie of [a, b]) expect((await call('me', 'GET', cookie)).errorCode).toBe('SESSION_REVOKED')
    expect((await call('login', 'POST', '', { ...credentials, password: newPassword })).code).toBe(200)
})

test('同一来源频繁登录收到限流提示，仍能查询注册开关', async () => {
    const call = await setup()
    const wrong = { ...credentials, password: 'wrong' }
    for (let i = 0; i < 10; i++) expect((await call('login', 'POST', '', wrong)).code).toBe(401)
    expect(await call('login', 'POST', '', wrong)).toMatchObject({ code: 429, errorCode: 'LOGIN_RATE_LIMITED' })
    expect((await call('config', 'GET')).code).toBe(200)
})
