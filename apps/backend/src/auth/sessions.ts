import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { AuthDevice, AuthUser } from '@fundmanager/contracts'

export type LoginDevice = Pick<AuthDevice, 'clientType' | 'deviceName'>

type SessionRow = AuthUser & {
    sessionId: string;    //独立于凭证的会话编号(必填)

    status: 'active' | 'disabled';    //账号状态(必填)

    expiresAt: string;    //固定到期时间(必填)

    revokedAt: string | null;    //未撤销时为空(必填，可为空)

    lastSeenAt: string;    //最近活动时间(必填)
}

function digest(token: string) {
    return createHash('sha256').update(token).digest('hex')
}

// 在签发新会话时清理，已撤销记录保留到原到期时间。
function cleanupExpired(database: DatabaseSync) {
    return database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString()).changes
}

/** 仅在注册或验证密码后的事务中调用。token 只用于写入客户端凭证，公开响应只取 session。 */
export function issueSession(database: DatabaseSync, user: AuthUser, device: LoginDevice, remember: boolean) {
    const now = new Date()
    const createdAt = now.toISOString()
    const expiresAt = new Date(now.getTime() + (remember ? 30 : 7) * 86_400_000).toISOString()
    const token = randomBytes(32).toString('base64url')
    const sessionId = randomUUID()
    cleanupExpired(database)
    database.prepare(`
        INSERT INTO sessions(id, user_id, token_hash, client_type, device_name, created_at, last_seen_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sessionId, user.id, digest(token), device.clientType, device.deviceName, createdAt, createdAt, expiresAt)
    return { sessionId, token, session: { user, expiresAt } }
}

/** 使用凭证摘要查找会话，撤销和设备管理仅作用于指定用户。 */
export function createSessionStore(database: DatabaseSync) {
    function resolve(token: string) {
        const row = database.prepare(`
            SELECT u.id, u.username, u.nickname, u.status, s.id AS sessionId, s.expires_at AS expiresAt,
                s.revoked_at AS revokedAt, s.last_seen_at AS lastSeenAt
            FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?
        `).get(digest(token)) as SessionRow | undefined
        if (!row) return { error: 'AUTH_REQUIRED' } as const
        if (row.revokedAt) return { error: 'SESSION_REVOKED' } as const
        const now = new Date()
        if (row.expiresAt <= now.toISOString()) return { error: 'SESSION_EXPIRED' } as const
        if (row.status !== 'active') return { error: 'ACCOUNT_DISABLED' } as const

        if (now.getTime() - Date.parse(row.lastSeenAt) >= 300_000) {
            database.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now.toISOString(), row.sessionId)
        }
        const { id, username, nickname, sessionId, expiresAt } = row
        return { sessionId, session: { user: { id, username, nickname }, expiresAt } }
    }

    function list(userId: string, currentId: string): AuthDevice[] {
        const rows = database.prepare(`
            SELECT id, client_type AS clientType, device_name AS deviceName, created_at AS createdAt,
                last_seen_at AS lastSeenAt, expires_at AS expiresAt
            FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
            ORDER BY last_seen_at DESC, id
        `).all(userId, new Date().toISOString()) as Omit<AuthDevice, 'isCurrent'>[]
        return rows.map(row => ({ ...row, isCurrent: row.id === currentId }))
    }

    function revoke(userId: string, sessionId: string): boolean {
        const now = new Date().toISOString()
        return database.prepare(`
            UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id = ? AND revoked_at IS NULL AND expires_at > ?
        `).run(now, userId, sessionId, now).changes === 1
    }

    function revokeAll(userId: string) {
        const now = new Date().toISOString()
        return database.prepare(`
            UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
        `).run(now, userId, now).changes
    }

    // 长连接仅保留公开会话编号，发送前重新检查账号和会话状态。
    function isActive(userId: string, sessionId: string): boolean {
        return !!database.prepare(`
            SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
            WHERE s.user_id = ? AND s.id = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status = 'active'
        `).get(userId, sessionId, new Date().toISOString())
    }

    return { resolve, list, revoke, revokeAll, isActive }
}
