import { test } from 'vitest'
import * as assert from 'node:assert'
import { build } from '../helper'

test('example is loaded', async () => {
    const app = await build()

    const res = await app.inject({
        url: '/example'
    })

    assert.deepStrictEqual(res.json(), { code: '0', data: 'this is an example', msg: '成功' })
})
