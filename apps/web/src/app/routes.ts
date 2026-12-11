import { useSyncExternalStore } from 'react'

export type Route =
    | { page: 'assets' }
    | { page: 'ledger' }
    | { page: 'position'; fundCode: string }

function readHash() {
    return window.location.hash
}

function subscribeToHash(listener: () => void) {
    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
}

/** 订阅浏览器地址的 hash 变化，供应用切换当前页面。 */
export function useRoute(): Route {
    const hash = useSyncExternalStore(subscribeToHash, readHash)
    const route = hash.slice(1)
    if (route.startsWith('/position/')) {
        return { page: 'position', fundCode: decodeURIComponent(route.slice('/position/'.length)) }
    }
    return route === '/ledger' ? { page: 'ledger' } : { page: 'assets' }
}

/** 将页面和基金代码写入 hash，使前进和后退可以恢复页面。 */
export function navigate(route: Route) {
    const path = route.page === 'position'
        ? `/position/${encodeURIComponent(route.fundCode)}`
        : `/${route.page}`
    window.location.hash = path
}
