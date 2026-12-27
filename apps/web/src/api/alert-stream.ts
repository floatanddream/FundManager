import type { AlertStreamEvent } from '@fundmanager/contracts'
import type { ApiFailure } from '@/api/client'

/** 读取一次账本事件流，收到任何数据时通知调用方重置超时计时。 */
export async function readAlertStream(
    token: string,
    signal: AbortSignal,
    onEvent: (event: AlertStreamEvent) => void,
    onData: () => void,
) {
    const response = await fetch('/api/alerts/stream', {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        signal,
    })
    if (!response.ok) {
        const error = new Error(`预警消息连接失败（${response.status}）`) as ApiFailure
        error.status = response.status
        throw error
    }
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
