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

export function useRoute(): Route {
    const hash = useSyncExternalStore(subscribeToHash, readHash)
    const route = hash.slice(1)
    if (route.startsWith('/position/')) {
        return { page: 'position', fundCode: decodeURIComponent(route.slice('/position/'.length)) }
    }
    return route === '/ledger' ? { page: 'ledger' } : { page: 'assets' }
}

export function navigate(route: Route) {
    const path = route.page === 'position'
        ? `/position/${encodeURIComponent(route.fundCode)}`
        : `/${route.page}`
    window.location.hash = path
}
