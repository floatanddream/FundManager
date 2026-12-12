import { test } from 'vitest'
import * as assert from 'node:assert'
import { build } from '../helper'

test('default root route', async () => {
    const app = await build()

    const res = await app.inject({
        url: '/'
    })
    assert.deepStrictEqual(res.json(), { code: 200, errorCode: null, data: { root: true }, msg: 'FundManager 后端服务正在运行' })
})
