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
        assert.deepEqual(response.json(), {
            code: 503, errorCode: 'AUTH_NOT_CONFIGURED', data: null, msg: '后端尚未配置账本用户或访问令牌'
        })
    })

    it('三条读取路径检查令牌，写入前校验字段', async () => {
        process.env.FUND_LEDGER_TOKEN = 'ledger-access-test-token'
        process.env.FUND_LEDGER_USER_ID = 'ledger-access-test-user'
        const app = await build()
        for (const url of ['/api/trades', '/api/assets', '/api/assets/001557']) {
            const response = await app.inject({ url, headers: { authorization: 'Bearer incorrect' } })
            assert.equal(response.statusCode, 401, url)
            assert.deepEqual(response.json(), {
                code: 401, errorCode: 'INVALID_TOKEN', data: null, msg: '账本访问令牌无效，请重新连接账本'
            })
        }
        const response = await app.inject({
            method: 'POST',
            url: '/api/trades',
            headers: { authorization: 'Bearer ledger-access-test-token' },
            payload: { fundCode: 'invalid' },
        })
        assert.equal(response.statusCode, 400)
        assert.equal(response.json().code, 400)
        assert.equal(response.json().errorCode, 'INVALID_REQUEST')
        assert.equal(response.json().data, null)
        assert.match(response.json().msg, /请求参数校验失败.*fundName/)
    })

    it('空账本返回数组，未知基金与未知接口分别返回业务错误码', async () => {
        process.env.FUND_LEDGER_TOKEN = 'test-token'
        process.env.FUND_LEDGER_USER_ID = 'test-owner'
        const app = await build()
        const headers = { authorization: 'Bearer test-token' }
        const trades = await app.inject({ url: '/api/trades', headers })
        assert.equal(trades.statusCode, 200)
        assert.deepEqual(trades.json(), { code: 200, errorCode: null, data: [], msg: '账本暂无交易记录' })
        for (const [url, code, msg] of [
            ['/api/assets/001557', 'FUND_NOT_FOUND', '账本中没有基金 001557 的交易记录'],
            ['/api/missing', 'NOT_FOUND', '未找到匹配的 GET 接口，请检查请求路径和方法']
        ]) {
            const response = await app.inject({ url, headers })
            assert.equal(response.statusCode, 404)
            assert.equal(response.json().code, 404)
            assert.equal(response.json().errorCode, code)
            assert.equal(response.json().data, null)
            assert.equal(response.json().msg, msg)
        }
    })
})
