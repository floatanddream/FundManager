import { create } from 'zustand'

// 固定令牌直接用于认证。账号凭证由浏览器管理，前端只传本次连接的取消信号。
export type LedgerCredential = string | AbortSignal

export type LedgerSession = {
    id: string;    //本次连接的缓存标识(必填)
} & (
    | { mode: 'legacy'; credential: string }
    | { mode: 'account'; credential: AbortSignal; userId: string }
)

type SessionStore = {
    session: LedgerSession | null;    //未连接时为空(必填)

    notice?: string;    //返回登录页的原因(非必填)

    setSession: (session: LedgerSession | null, notice?: string) => void;    //切换当前连接(必填)
}

/** 只保存当前连接，用户资料和设备列表由查询缓存管理。 */
export const useSession = create<SessionStore>((set) => ({
    session: null,
    setSession: (session, notice) => set({ session, notice }),
}))
