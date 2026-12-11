import { create } from 'zustand'

export type LedgerSession = {
    id: string;    //本次连接的缓存标识(必填)

    token: string;    //账本访问令牌(必填)
}

type SessionStore = {
    session: LedgerSession | null;    //当前已连接账本，可为空(必填)

    setSession: (session: LedgerSession | null) => void;    //更新当前连接(必填)
}

/** 仅在页面内存中保存当前账本的令牌和缓存标识。 */
export const useSession = create<SessionStore>((set) => ({
    session: null,
    setSession: (session) => set({ session }),
}))
