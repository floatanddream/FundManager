import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'vitest'
import { build } from '../helper'

describe('账本接口拒绝未配置、未授权和字段无效的请求', () => {
    afterEach(() => {
        if (previousToken === undefined) delete process.env.FUND_LEDGER_TOKEN
        else process.env.FUND_LEDGER_TOKEN = previousToken
        if (previousUser === undefined) delete process.env.FUND_LEDGER_USER_ID
        else process.env.FUND_LEDGER_USER_ID = previousUser
    })

    const previousToken = process.env.FUND_LEDGER_TOKEN
    const previousUser = process.env.FUND_LEDGER_USER_ID

    it('缺少身份配置时关闭访问', async () => {
        delete process.env.FUND_LEDGER_TOKEN
        delete process.env.FUND_LEDGER_USER_ID
        const app = await build()
        const response = await app.inject({ url: '/api/assets' })
        assert.equal(response.statusCode, 503)
    })

    it('三条读取路径检查令牌，写入前校验字段', async () => {
        process.env.FUND_LEDGER_TOKEN = 'ledger-access-test-token'
        process.env.FUND_LEDGER_USER_ID = 'ledger-access-test-user'
        const app = await build()
        for (const url of ['/api/trades', '/api/assets', '/api/assets/001557']) {
            const response = await app.inject({ url, headers: { authorization: 'Bearer incorrect' } })
            assert.equal(response.statusCode, 401, url)
        }
        const response = await app.inject({
            method: 'POST',
            url: '/api/trades',
            headers: { authorization: 'Bearer ledger-access-test-token' },
            payload: { fundCode: 'invalid' },
        })
        assert.equal(response.statusCode, 400)
    })
})
