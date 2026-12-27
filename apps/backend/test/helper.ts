import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { onTestFinished } from 'vitest'

const require = createRequire(import.meta.url)
const helper = require('fastify-cli/helper.js')
const appPath = fileURLToPath(new URL('../dist/app.js', import.meta.url))

/** 配置 Fastify 测试加载器，沿用被测应用的插件注册方式。 */
function config() {
    return {
        skipOverride: true
    }
}

/** 为每个测试使用内存账本，并在测试结束时恢复原有数据库配置。 */
async function build(sharedMemoryId?: string) {
    const previousDbPath = process.env.FUND_LEDGER_DB_PATH
    process.env.FUND_LEDGER_DB_PATH = sharedMemoryId
        ? 'file:' + encodeURIComponent(sharedMemoryId) + '?mode=memory&cache=shared'
        : ':memory:'

    let app
    try {
        app = await helper.build([appPath], config())
    } catch (error) {
        restoreDbPath(previousDbPath)
        throw error
    }

    onTestFinished(async () => {
        try {
            await app.close()
        } finally {
            restoreDbPath(previousDbPath)
        }
    })

    return app
}

function restoreDbPath(dbPath: string | undefined): void {
    if (dbPath === undefined) delete process.env.FUND_LEDGER_DB_PATH
    else process.env.FUND_LEDGER_DB_PATH = dbPath
}

export {
    config,
    build
}
