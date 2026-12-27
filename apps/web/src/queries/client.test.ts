import { afterEach, expect, test } from 'vitest'
import { useSession } from '../stores/session'
import { clearLedger, connectAccount, handleAccessError, meKey, queryClient } from './client'

afterEach(() => {
    clearLedger()
    queryClient.clear()
})

test('切换账号中止旧请求并清空个人数据，旧请求返回 401 不影响新账号', () => {
    connectAccount('a')
    const first = useSession.getState().session
    if (first?.mode !== 'account') throw new Error('测试账号未连接')
    const key = ['ledger', first.id, 'trades']
    queryClient.setQueryData(key, ['交易记录'])
    connectAccount('b')
    expect(queryClient.getQueryData(key)).toBeUndefined()
    expect(first.credential.aborted).toBe(true)
    handleAccessError(Object.assign(new Error(), { status: 401, sessionSignal: first.credential }))
    expect(useSession.getState().session).toMatchObject({ userId: 'b' })
})

test('输错原密码保留登录，设备被撤销后清空会话', () => {
    connectAccount('a')
    const current = useSession.getState().session
    if (current?.mode !== 'account') throw new Error('测试账号未连接')
    const failure = { status: 401, sessionSignal: current.credential }
    handleAccessError(Object.assign(new Error(), failure, { errorCode: 'INVALID_CREDENTIALS' }))
    expect(useSession.getState().session).toBe(current)
    handleAccessError(Object.assign(new Error('设备已退出'), failure, { errorCode: 'SESSION_REVOKED' }))
    expect(useSession.getState().session).toBeNull()
    expect(queryClient.getQueryData(meKey)).toBeNull()
})
