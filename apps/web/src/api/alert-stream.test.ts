import { expect, test, vi } from 'vitest'
import { readAlertStream } from './alert-stream'

test('事件流跨分块解析事件并忽略心跳，令牌仅放在请求头', async () => {
    const encoder = new TextEncoder()
    const body = new ReadableStream({
        start(controller) {
            for (const part of [': ping\r\nevent: rea', 'dy\r\ndata: {"unreadCount":', '2}\r\n\r\n']) {
                controller.enqueue(encoder.encode(part))
            }
            controller.close()
        },
    })
    const fetchMock = vi.fn().mockResolvedValue(new Response(body))
    vi.stubGlobal('fetch', fetchMock)
    try {
        const events = vi.fn()
        const onData = vi.fn()
        await readAlertStream('secret', new AbortController().signal, events, onData)
        expect(events).toHaveBeenCalledExactlyOnceWith({ type: 'ready', data: { unreadCount: 2 } })
        expect(onData).toHaveBeenCalledTimes(3)
        expect(fetchMock).toHaveBeenCalledWith('/api/alerts/stream', expect.objectContaining({
            headers: { Accept: 'text/event-stream', Authorization: 'Bearer secret' },
        }))
    } finally {
        vi.unstubAllGlobals()
    }
})

test('认证失败保留状态码供会话清理', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })))
    try {
        await expect(readAlertStream('expired', new AbortController().signal, vi.fn(), vi.fn()))
            .rejects.toMatchObject({ status: 401 })
    } finally {
        vi.unstubAllGlobals()
    }
})
