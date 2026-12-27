import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, onTestFinished, test } from 'vitest'
import { createAuthStore } from '../../src/auth/store.js'
import { applyMigrations } from '../../src/plugins/database.js'

const account = { username: 'oldledger', password: '原账本绑定测试密码 2026-12' }

test('旧账本绑定保留原编号及交易，拒绝重复绑定和重复用户名', async () => {
    const database = new DatabaseSync(':memory:')
    onTestFinished(() => database.close())
    database.exec('PRAGMA foreign_keys = ON')
    applyMigrations(database)
    database.prepare('INSERT INTO ledger_accounts(user_id) VALUES (?)').run('legacy')
    database.prepare('INSERT INTO ledger_accounts(user_id) VALUES (?)').run('second')
    database.prepare(`
        INSERT INTO trades(id, user_id, fund_code, fund_name, trade_type, trade_date, shares, nav, fee)
        VALUES ('trade', 'legacy', '001577', '测试基金', 'buy', '2026-12-10', 10, 1, 0)
    `).run()
    const auth = createAuthStore(database)
    expect(auth.isBound('legacy')).toBe(false)
    expect(await auth.bindLedger('missing', account)).toEqual({ error: 'LEDGER_NOT_FOUND' })
    expect(await auth.bindLedger('legacy', account)).toEqual({ id: 'legacy', username: 'oldledger', nickname: 'oldledger' })
    expect(auth.isBound('legacy')).toBe(true)
    expect(await auth.bindLedger('legacy', account)).toEqual({ error: 'LEDGER_ALREADY_BOUND' })
    expect(await auth.bindLedger('second', account)).toEqual({ error: 'USERNAME_TAKEN' })
    expect(auth.isBound('second')).toBe(false)
    expect(database.prepare('SELECT user_id FROM trades WHERE id = ?').get('trade')?.user_id).toBe('legacy')
    expect(database.prepare('SELECT last_login_at FROM users WHERE id = ?').get('legacy')?.last_login_at).toBeNull()
    expect(await auth.login(account, { clientType: 'web', deviceName: '电脑' })).toHaveProperty('session')
})

test('升级账号表保留已有账号和设备会话', () => {
    const database = new DatabaseSync(':memory:')
    onTestFinished(() => database.close())
    database.exec(readFileSync(new URL('../../../../databases/001_initial.sql', import.meta.url), 'utf8'))
    database.exec(readFileSync(new URL('../../../../databases/016_auth_accounts.sql', import.meta.url), 'utf8'))
    database.exec(`
        INSERT INTO ledger_accounts(user_id) VALUES ('legacy');
        INSERT INTO users(id, username, nickname, password_hash, created_at, updated_at, last_login_at)
        VALUES ('legacy', 'olduser', '旧账号', 'hash', '2026-12-01', '2026-12-01', '2026-12-01');
        INSERT INTO sessions(id, user_id, token_hash, client_type, device_name, created_at, last_seen_at, expires_at)
        VALUES ('device', 'legacy', 'token', 'web', '电脑', '2026-12-01', '2026-12-01', '2027-01-01');
    `)
    applyMigrations(database)
    applyMigrations(database)
    expect(database.prepare('SELECT id, last_login_at FROM users').get()).toEqual({ id: 'legacy', last_login_at: '2026-12-01' })
    expect(database.prepare('SELECT id, user_id FROM sessions').get()).toEqual({ id: 'device', user_id: 'legacy' })
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})
