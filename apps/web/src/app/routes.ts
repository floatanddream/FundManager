import { useSyncExternalStore } from 'react'

export type Route =
    | { page: 'login' }
    | { page: 'register' }
    | { page: 'settings'; tab: 'account' | 'security' | 'devices' }
    | { page: 'assets' }
    | { page: 'analysis' }
    | { page: 'funds' }
    | { page: 'fundDetail'; fundCode: string }
    | { page: 'ledger' }
    | { page: 'alerts'; fundCode?: string }
    | { page: 'position'; fundCode: string }

function readHash() {
    return window.location.hash
}

function subscribeToHash(listener: () => void) {
    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
}

/** 同时订阅页面路径和 hash 内的筛选参数，浏览器前进后退时一起恢复。 */
export function useRouteHash() {
    return useSyncExternalStore(subscribeToHash, readHash)
}

/** 订阅浏览器地址的 hash 变化，供应用切换当前页面。 */
export function useRoute(): Route {
    const route = useRouteHash().slice(1).split('?')[0]
    if (route === '/login') return { page: 'login' }
    if (route === '/register') return { page: 'register' }
    if (route === '/settings/account') return { page: 'settings', tab: 'account' }
    if (route === '/settings/security') return { page: 'settings', tab: 'security' }
    if (route === '/settings/devices') return { page: 'settings', tab: 'devices' }
    if (route === '/analysis') return { page: 'analysis' }
    if (route === '/funds') return { page: 'funds' }
    if (route === '/alerts') return { page: 'alerts' }
    if (/^\/alerts\/\d{6}$/.test(route)) return { page: 'alerts', fundCode: route.slice(-6) }
    if (/^\/funds\/\d{6}$/.test(route)) return { page: 'fundDetail', fundCode: route.slice(-6) }
    if (route.startsWith('/position/')) {
        return { page: 'position', fundCode: decodeURIComponent(route.slice('/position/'.length)) }
    }
    return route === '/ledger' ? { page: 'ledger' } : { page: 'assets' }
}

/** 将页面和基金代码写入 hash，使前进和后退可以恢复页面。 */
export function navigate(route: Route) {
    if (route.page === 'settings') {
        window.location.hash = '/settings/' + route.tab
        return
    }
    if (route.page === 'alerts' && route.fundCode) {
        window.location.hash = '/alerts/' + encodeURIComponent(route.fundCode)
        return
    }
    if (route.page === 'fundDetail') {
        window.location.hash = '/funds/' + route.fundCode
        return
    }
    const path = route.page === 'position'
        ? `/position/${encodeURIComponent(route.fundCode)}`
        : `/${route.page}`
    window.location.hash = path
}
