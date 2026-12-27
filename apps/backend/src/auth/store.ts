import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { AuthUser, ChangePasswordRequest, LoginRequest, RegisterRequest } from '@fundmanager/contracts'
import { inTransaction } from '../ledger/sqlite-transaction.js'
import { hashPassword, verifyPassword } from './password.js'
import { createSessionStore, issueSession, type LoginDevice } from './sessions.js'

function validLength(value: string, min: number, max: number) {
    const length = Array.from(value).length
    return length >= min && length <= max
}

function normalizeUsername(input: string) {
    const name = input.trim()
    return /^[a-zA-Z0-9_]{4,32}$/.test(name) ? name.toLowerCase() : null
}

async function prepareAccount(input: RegisterRequest) {
    const name = input.username.trim()
    const username = normalizeUsername(name)
    const nickname = input.nickname?.trim() ?? name
    if (!username || !validLength(nickname, 1, 32) || !validLength(input.password, 15, 128)) {
        return null
    }
    const passwordHash = await hashPassword(input.password)
    return { username, nickname, passwordHash }
}

/** 绑定已迁移的 SQLite 连接。账号注册始终创建新账本，旧账本的绑定不走注册入口。 */
export function createAuthStore(database: DatabaseSync) {
    const sessions = createSessionStore(database)

    // 旧令牌不得访问已经绑定账号的账本，包括已停用账号。
    function isBound(userId: string): boolean {
        return !!database.prepare('SELECT 1 FROM users WHERE id = ?').get(userId)
    }

    // 仅本机工具调用，保留原账本编号和全部业务记录。
    async function bindLedger(userId: string, input: RegisterRequest) {
        const fields = await prepareAccount(input)
        if (!fields) return { error: 'INVALID_REQUEST' } as const
        const { username, nickname, passwordHash } = fields
        return inTransaction(database, () => {
            if (!database.prepare('SELECT 1 FROM ledger_accounts WHERE user_id = ?').get(userId)) {
                return { error: 'LEDGER_NOT_FOUND' } as const
            }
            if (isBound(userId)) return { error: 'LEDGER_ALREADY_BOUND' } as const
            if (database.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
                return { error: 'USERNAME_TAKEN' } as const
            }
            const now = new Date().toISOString()
            database.prepare(`
                INSERT INTO users(id, username, nickname, password_hash, created_at, updated_at, last_login_at)
                VALUES (?, ?, ?, ?, ?, ?, NULL)
            `).run(userId, username, nickname, passwordHash, now, now)
            return { id: userId, username, nickname }
        })
    }

    async function register(input: RegisterRequest, device: LoginDevice) {
        const fields = await prepareAccount(input)
        if (!fields) return { error: 'INVALID_REQUEST' } as const
        const { username, nickname, passwordHash } = fields
        return inTransaction(database, () => {
            if (database.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
                return { error: 'USERNAME_TAKEN' } as const
            }
            const user = { id: randomUUID(), username, nickname }
            const now = new Date().toISOString()
            database.prepare('INSERT INTO ledger_accounts(user_id) VALUES (?)').run(user.id)
            database.prepare(`
                INSERT INTO users(id, username, nickname, password_hash, created_at, updated_at, last_login_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(user.id, username, nickname, passwordHash, now, now, now)
            return issueSession(database, user, device, false)
        })
    }

    async function login(input: LoginRequest, device: LoginDevice) {
        const username = normalizeUsername(input.username)
        const invalid = { error: 'INVALID_CREDENTIALS' } as const
        if (!username || !validLength(input.password, 15, 128)) return invalid
        const row = database.prepare('SELECT id, password_hash FROM users WHERE username = ? AND status = ?')
            .get(username, 'active')
        if (!await verifyPassword(input.password, row?.password_hash as string | undefined) || !row) return invalid

        return inTransaction(database, () => {
            // 异步校验期间可能已改密或停用，签发前重新检查。
            const user = database.prepare(`
                UPDATE users SET last_login_at = ? WHERE id = ? AND password_hash = ? AND status = 'active'
                RETURNING id, username, nickname
            `).get(new Date().toISOString(), row.id, row.password_hash) as AuthUser | undefined
            if (!user) return invalid
            return issueSession(database, user, device, input.rememberMe ?? false)
        })
    }

    function updateNickname(userId: string, nickname: string) {
        const value = nickname.trim()
        if (!validLength(value, 1, 32)) return { error: 'INVALID_REQUEST' } as const
        const user = database.prepare(`
            UPDATE users SET nickname = ?, updated_at = ? WHERE id = ? AND status = 'active'
            RETURNING id, username, nickname
        `).get(value, new Date().toISOString(), userId) as AuthUser | undefined
        return user ?? { error: 'ACCOUNT_DISABLED' } as const
    }

    async function replacePassword(userId: string, password: string, expectedHash: string) {
        if (!validLength(password, 15, 128)) return { error: 'INVALID_REQUEST' } as const
        const next = await hashPassword(password)
        return inTransaction(database, () => {
            const result = database.prepare(`
                UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND password_hash = ? AND status = 'active'
            `).run(next, new Date().toISOString(), userId, expectedHash)
            if (!result.changes) return { error: 'INVALID_CREDENTIALS' } as const
            sessions.revokeAll(userId)
            return null
        })
    }

    function activeHash(userId: string) {
        return database.prepare("SELECT password_hash FROM users WHERE id = ? AND status = 'active'")
            .get(userId)?.password_hash as string | undefined
    }

    async function changePassword(userId: string, input: ChangePasswordRequest) {
        const hash = activeHash(userId)
        if (!hash || !await verifyPassword(input.currentPassword, hash)) return { error: 'INVALID_CREDENTIALS' } as const
        if (input.currentPassword === input.newPassword) return { error: 'INVALID_REQUEST' } as const
        return replacePassword(userId, input.newPassword, hash)
    }

    // 仅供本机受控重置工具调用，不能作为用户改密接口。
    async function resetPassword(userId: string, password: string) {
        const hash = activeHash(userId)
        if (!hash) return { error: 'INVALID_CREDENTIALS' } as const
        return replacePassword(userId, password, hash)
    }

    function disable(userId: string) {
        return inTransaction(database, () => {
            const result = database.prepare("UPDATE users SET status = 'disabled', updated_at = ? WHERE id = ? AND status = 'active'")
                .run(new Date().toISOString(), userId)
            sessions.revokeAll(userId)
            return result.changes === 1
        })
    }

    return { register, login, updateNickname, changePassword, resetPassword, disable, sessions, isBound, bindLedger }
}
