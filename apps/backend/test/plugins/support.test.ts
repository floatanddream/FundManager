import { onTestFinished, test } from 'vitest'
import * as assert from 'node:assert'

import Fastify from 'fastify'
import Support from '../../src/plugins/support'

test('support works standalone', async () => {
    const fastify = Fastify()
    onTestFinished(() => fastify.close())
    // eslint-disable-next-line no-void
    void fastify.register(Support)
    await fastify.ready()

    assert.equal(fastify.someSupport(), 'hugs')
})
