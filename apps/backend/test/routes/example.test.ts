import { test } from 'vitest'
import * as assert from 'node:assert'
import { build } from '../helper'

test('example is loaded', async () => {
    const app = await build()

    const res = await app.inject({
        url: '/example'
    })

    assert.deepStrictEqual(res.json(), { code: 200, errorCode: null, data: 'this is an example', msg: '已返回示例接口数据' })
})
