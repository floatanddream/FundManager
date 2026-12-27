import { argon2, randomBytes, timingSafeEqual } from 'node:crypto'

const options = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 }
const prefix = `$argon2id$v=19$m=${options.memory},t=${options.passes},p=${options.parallelism}$`

// 保留输入中的空格和大小写，派生计算在 SQLite 写事务外完成。
function derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        argon2('argon2id', { ...options, message: password, nonce: salt }, (error, result) => {
            if (error) reject(error)
            else resolve(result)
        })
    })
}

/** 每次写入使用独立随机盐，返回包含参数、盐和摘要的 PHC 字符串。 */
export async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16)
    const hash = await derive(password, salt)
    return prefix + salt.toString('base64').replace(/=+$/, '') + '$' + hash.toString('base64').replace(/=+$/, '')
}

/** 仅验证本服务支持的参数。账号不存在时仍执行一次相同成本的派生。 */
export async function verifyPassword(password: string, encoded?: string): Promise<boolean> {
    const fields = encoded?.startsWith(prefix) ? encoded.slice(prefix.length).split('$') : []
    const salt = Buffer.from(fields[0] ?? '', 'base64')
    const actual = await derive(password, salt.length === 16 ? salt : randomBytes(16))
    if (fields.length !== 2 || salt.length !== 16) return false
    const expected = Buffer.from(fields[1], 'base64')
    return expected.length === actual.length && timingSafeEqual(expected, actual)
}
