import { DatabaseSync } from 'node:sqlite'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createAuthStore } from '../../src/auth/store.js'
import { applyMigrations } from '../../src/plugins/database.js'

const login = { username: 'funduser', password: '  保留空格的中文登录密码示例 2026  ' }
const web = { clientType: 'web', deviceName: '电脑' } as const
const phone = { clientType: 'app', deviceName: '手机' } as const

async function setup() {
    const db = new DatabaseSync(':memory:')
    onTestFinished(() => {
        db.close()
        vi.useRealTimers()
    })
    applyMigrations(db)
    const auth = createAuthStore(db)
    const first = await auth.register({ ...login, username: ' FundUser ' }, web)
    if ('error' in first) throw new Error(first.error)
    return { db, auth, first, userId: first.session.user.id }
}

test('注册创建空账本和会话，重复用户名不产生额外账本', async () => {
    const { db, auth, first, userId } = await setup()
    expect(first.session.user).toEqual({ id: userId, username: 'funduser', nickname: 'FundUser' })
    expect(await auth.register(login, web)).toEqual({ error: 'USERNAME_TAKEN' })
    expect(db.prepare('SELECT user_id FROM ledger_accounts').all()).toEqual([{ user_id: userId }])
    expect(db.prepare('SELECT password_hash FROM users').get()?.password_hash).toMatch(/^\$argon2id\$/)
    expect(db.prepare('SELECT token_hash FROM sessions').get()?.token_hash).not.toBe(first.token)
    expect(await auth.login({ ...login, password: login.password.trim() }, phone)).toEqual({ error: 'INVALID_CREDENTIALS' })
})

test('设备活动不延长固定期限，新登录清理过期会话', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = Date.parse('2026-12-01T00:00:00Z')
    vi.setSystemTime(start)
    const { db, auth, first, userId } = await setup()
    const second = await auth.login({ ...login, rememberMe: true }, phone)
    if ('error' in second) throw new Error(second.error)
    const { sessions } = auth
    vi.setSystemTime(start + 60_000)
    sessions.resolve(first.token)
    expect(sessions.list(userId, first.sessionId).find(item => item.isCurrent)?.lastSeenAt).toBe(new Date(start).toISOString())
    vi.setSystemTime(start + 300_000)
    sessions.resolve(first.token)
    expect(sessions.list(userId, first.sessionId)[0].lastSeenAt).toBe(new Date().toISOString())
    vi.setSystemTime(start + 7 * 86_400_000)
    expect(sessions.resolve(first.token)).toEqual({ error: 'SESSION_EXPIRED' })
    expect(sessions.list(userId, second.sessionId)).toMatchObject([{ isCurrent: true, expiresAt: '2026-12-31T00:00:00.000Z' }])
    await auth.login(login, web)
    expect(db.prepare('SELECT id FROM sessions WHERE id = ?').get(first.sessionId)).toBeUndefined()
})

test('只能撤销自己的设备，改密后旧会话和旧密码失效', async () => {
    const { auth, first, userId } = await setup()
    const second = await auth.login(login, phone)
    if ('error' in second) throw new Error(second.error)
    expect(auth.sessions.revoke('other', second.sessionId)).toBe(false)
    expect(auth.sessions.revoke(userId, second.sessionId)).toBe(true)
    expect(auth.sessions.resolve(second.token)).toEqual({ error: 'SESSION_REVOKED' })
    auth.updateNickname(userId, '新昵称')
    expect(auth.sessions.resolve(first.token)).toMatchObject({ session: { user: { nickname: '新昵称' } } })
    const newPassword = '新的登录密码示例 2026-12'
    expect(await auth.changePassword(userId, { currentPassword: 'incorrect password', newPassword }))
        .toEqual({ error: 'INVALID_CREDENTIALS' })
    expect(await auth.changePassword(userId, { currentPassword: login.password, newPassword })).toBeNull()
    expect(auth.sessions.resolve(first.token)).toEqual({ error: 'SESSION_REVOKED' })
    expect(await auth.login(login, web)).toEqual({ error: 'INVALID_CREDENTIALS' })
    expect(await auth.login({ ...login, password: newPassword }, web)).toHaveProperty('session')
})

test('本机重置和停用都撤销会话，停用后不可再次登录', async () => {
    const { auth, first, userId } = await setup()
    const reset = { ...login, password: '新的临时登录密码 2026-12' }
    expect(await auth.resetPassword(userId, reset.password)).toBeNull()
    expect(auth.sessions.resolve(first.token)).toEqual({ error: 'SESSION_REVOKED' })
    const current = await auth.login(reset, web)
    if ('error' in current) throw new Error(current.error)
    expect(auth.disable(userId)).toBe(true)
    expect(auth.sessions.resolve(current.token)).toEqual({ error: 'SESSION_REVOKED' })
    expect(await auth.login(reset, web)).toEqual({ error: 'INVALID_CREDENTIALS' })
})
