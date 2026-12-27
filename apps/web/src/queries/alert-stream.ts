import type { AlertNotification, AlertUnreadResponse } from '@fundmanager/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { ApiFailure } from '@/api/client'
import { readAlertStream } from '@/api/alert-stream'
import { useSession, type LedgerSession } from '@/stores/session'

const reconnectDelays = [1, 3, 5, 10, 15, 30]

/** 订阅当前账本消息，断线后退避重连并返回连接状态。 */
export function useAlertStream(session: LedgerSession, onNotification: (item: AlertNotification) => void): boolean {
    const client = useQueryClient()
    const callback = useRef(onNotification)
    const [connectedId, setConnectedId] = useState<string | null>(null)
    const { id, token } = session

    useEffect(() => {
        callback.current = onNotification
    }, [onNotification])

    useEffect(() => {
        let stopped = false
        let attempt = 0
        let countVersion = 0
        let controller: AbortController | undefined
        let watchdog: ReturnType<typeof setTimeout> | undefined
        let retry: ReturnType<typeof setTimeout> | undefined
        const seen = new Set<string>()
        const key = ['ledger', id, 'alert-notifications'] as const
        const current = () => !stopped && useSession.getState().session?.id === id

        const refresh = () => {
            if (!current()) return
            void client.invalidateQueries({ queryKey: [...key, 'unread'] })
            void client.invalidateQueries({ queryKey: [...key, 'history'] })
        }
        const updateCount = async (unreadCount: number) => {
            const version = ++countVersion
            await client.cancelQueries({ queryKey: [...key, 'unread'] })
            if (current() && version === countVersion) {
                client.setQueryData<AlertUnreadResponse>([...key, 'unread'], { unreadCount })
            }
        }
        const connect = async () => {
            if (!current()) return
            controller = new AbortController()
            const active = controller
            const resetWatchdog = () => {
                clearTimeout(watchdog)
                watchdog = setTimeout(() => active.abort(), 60_000)
            }
            resetWatchdog()
            try {
                await readAlertStream(token, active.signal, (event) => {
                    if (!current()) return
                    if (event.type === 'ready') {
                        attempt = 0
                        setConnectedId(id)
                        void updateCount(event.data.unreadCount)
                        void client.invalidateQueries({ queryKey: [...key, 'history'] })
                    } else if (event.type === 'read') {
                        void updateCount(event.data.unreadCount)
                        void client.invalidateQueries({ queryKey: [...key, 'history'] })
                    } else {
                        countVersion += 1
                        void client.invalidateQueries({ queryKey: [...key, 'unread'] })
                        void client.invalidateQueries({ queryKey: [...key, 'history'] })
                        if (!seen.has(event.data.id)) {
                            seen.add(event.data.id)
                            if (seen.size > 1000) seen.delete(seen.values().next().value!)
                            callback.current(event.data)
                        }
                    }
                }, resetWatchdog)
            } catch (error) {
                if ((error as ApiFailure).status === 401 && current()) {
                    useSession.getState().setSession(null)
                    client.removeQueries({ queryKey: ['ledger', id] })
                }
            } finally {
                active.abort()
                clearTimeout(watchdog)
                if (current()) {
                    setConnectedId(null)
                    const delay = reconnectDelays[Math.min(attempt++, reconnectDelays.length - 1)]
                    retry = setTimeout(() => void connect(), delay * 1000)
                }
            }
        }

        window.addEventListener('focus', refresh)
        void connect()
        return () => {
            stopped = true
            controller?.abort()
            clearTimeout(watchdog)
            clearTimeout(retry)
            window.removeEventListener('focus', refresh)
        }
    }, [client, id, token])

    return connectedId === id
}
