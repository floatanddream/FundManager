import { afterEach, expect, test, vi } from 'vitest'
import { getMe, login } from './auth'
import { readAlertStream } from './alert-stream'
import { requestJson } from './client'

afterEach(() => vi.unstubAllGlobals())

test('账号登录和恢复使用同源 Cookie，账本请求与事件流不发送旧令牌', async () => {
    const session = { user: { id: 'a', username: 'owner', nickname: '昵称' }, expiresAt: '2027-01-01T00:00:00Z' }
    const fetchMock = vi.fn(async (path: string, options: RequestInit) => {
        expect(options.credentials).toBe('same-origin')
        expect(new Headers(options.headers).has('Authorization')).toBe(false)
        if (path === '/api/alerts/stream') return new Response('event: ready\ndata: {"unreadCount":0}\n\n')
        return Response.json({ code: 200, errorCode: null, data: path === '/api/trades' ? [] : session })
    })
    vi.stubGlobal('fetch', fetchMock)
    const input = { username: 'owner', password: ' sample password ', rememberMe: true }
    await login(input)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual(input)
    const { signal } = new AbortController()
    expect(await getMe(signal)).toEqual(session)
    expect(await requestJson('/api/trades', signal)).toEqual([])
    await readAlertStream(signal, new AbortController().signal, vi.fn(), vi.fn())
    expect(fetchMock).toHaveBeenCalledTimes(4)
})

test('登录失败保留服务端错误码，写请求不自动重试', async () => {
    const fetchMock = vi.fn(async () => Response.json({
        code: 503, errorCode: 'AUTH_NOT_CONFIGURED', msg: '账号存储尚未配置',
    }, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(login({ username: 'owner', password: 'sample password' }))
        .rejects.toMatchObject({ status: 503, errorCode: 'AUTH_NOT_CONFIGURED' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
})
