import type { LedgerCredential } from '@/stores/session'
import type { AlertStreamEvent } from '@fundmanager/contracts'
import { accessOptions, responseFailure } from './client'

/** 读取一次账本事件流，收到任何数据时通知调用方重置超时计时。 */
export async function readAlertStream(
    credential: LedgerCredential,
    signal: AbortSignal,
    onEvent: (event: AlertStreamEvent) => void,
    onData: () => void,
) {
    const access = accessOptions(credential, signal)
    const response = await fetch('/api/alerts/stream', {
        ...access,
        headers: { Accept: 'text/event-stream', ...access.headers },
    })
    if (!response.ok) throw await responseFailure(response, credential)
    if (!response.body) throw new Error('预警消息流为空')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let type = ''
    let data: string[] = []
    try {
        while (true) {
            const chunk = await reader.read()
            if (chunk.done) break
            onData()
            buffer += decoder.decode(chunk.value, { stream: true })
            let newline = buffer.indexOf('\n')
            while (newline !== -1) {
                const line = buffer.slice(0, newline).replace(/\r$/, '')
                buffer = buffer.slice(newline + 1)
                if (line === '') {
                    if (data.length && (type === 'ready' || type === 'notification' || type === 'read')) {
                        onEvent({ type, data: JSON.parse(data.join('\n')) } as AlertStreamEvent)
                    }
                    type = ''
                    data = []
                } else if (line.startsWith('event:')) {
                    type = line.slice(6).trimStart()
                } else if (line.startsWith('data:')) {
                    data.push(line.slice(5).replace(/^ /, ''))
                }
                newline = buffer.indexOf('\n')
            }
        }
    } finally {
        reader.releaseLock()
    }
}
