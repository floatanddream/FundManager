import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { DatabaseSync } from 'node:sqlite'
import { Writable } from 'node:stream'
import { createAuthStore } from '../auth/store.js'

// 密码输入时屏蔽终端回显，输入结束后恢复提示。
async function readPassword(prompt: string): Promise<string> {
    let hidden = false
    const output = new Writable({
        write(chunk, _encoding, callback) {
            if (!hidden) process.stdout.write(chunk)
            callback()
        }
    })
    const input = createInterface({ input: process.stdin, output, terminal: true })
    try {
        process.stdout.write(prompt)
        hidden = true
        return await input.question('')
    } finally {
        input.close()
        process.stdout.write('\n')
    }
}

// 必须显式指定已存在的数据库和原账本，避免误建数据库或猜测归属。
async function main() {
    const args = process.argv.slice(process.argv[2] === '--' ? 3 : 2)
    const [databaseArg, userId] = args
    if (!process.stdin.isTTY || !process.stdout.isTTY || args.length !== 2 || !databaseArg || !userId.trim()) {
        throw new Error('请在交互终端提供已备份的数据库路径和原账本编号')
    }
    const path = resolve(databaseArg)
    if (!existsSync(path) || !statSync(path).isFile()) throw new Error('数据库文件不存在')
    const database = new DatabaseSync(path)
    try {
        database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
        const column = database.prepare('PRAGMA table_info(users)').all().find(item => item.name === 'last_login_at')
        if (!column || column.notnull !== 0) throw new Error('请先通过正常的后端启动流程完成数据库迁移')
        if (!database.prepare('SELECT 1 FROM ledger_accounts WHERE user_id = ?').get(userId)) {
            throw new Error('原账本不存在')
        }
        const auth = createAuthStore(database)
        if (auth.isBound(userId)) throw new Error('原账本已经绑定账号')
        const input = createInterface({ input: process.stdin, output: process.stdout })
        let username: string
        try {
            username = await input.question('新账号用户名：')
            process.stdout.write('数据库 ' + path + '\n绑定后旧令牌立即失效。请确认已停写并完成备份。\n')
            const confirmation = await input.question('确认绑定账本 ' + userId + '，请输入该账本编号：')
            if (confirmation !== userId) throw new Error('账本编号不匹配，未执行绑定')
        } finally {
            input.close()
        }
        const password = await readPassword('新账号密码（至少 15 个字符）：')
        if (password !== await readPassword('再次输入密码：')) throw new Error('两次密码不一致')
        const result = await auth.bindLedger(userId, { username, password })
        if ('error' in result) throw new Error('绑定失败：' + result.error)
        process.stdout.write('账号已绑定原账本。请在 Web 支持账号登录后切换认证模式。\n')
    } finally {
        database.close()
    }
}

main().catch((error: unknown) => {
    process.stderr.write((error instanceof Error ? error.message : '账本绑定失败') + '\n')
    process.exitCode = 1
})
