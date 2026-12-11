import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { onTestFinished } from 'vitest'

const require = createRequire(import.meta.url)
const helper = require('fastify-cli/helper.js')
const appPath = fileURLToPath(new URL('../dist/app.js', import.meta.url))

function config() {
    return {
        skipOverride: true
    }
}

async function build() {
    const previousDbPath = process.env.FUND_LEDGER_DB_PATH
    process.env.FUND_LEDGER_DB_PATH = ':memory:'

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
