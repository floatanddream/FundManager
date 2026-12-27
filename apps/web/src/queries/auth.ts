import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { AuthSession, ChangePasswordRequest, UpdateProfileRequest } from '@fundmanager/contracts'
import * as auth from '@/api/auth'
import { useSession } from '@/stores/session'
import { clearLedger, meKey, queryClient, sessionInvalid } from './client'
import type { ApiFailure } from '@/api/client'

const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('fundmanager-account') : null

/** 账号切换时要求其他页面重新向服务端核实身份，不在标签页间传递凭证。 */
export function listenForAccountChange() {
    function verify() {
        void queryClient.refetchQueries({ queryKey: meKey, type: 'active' }, { cancelRefetch: false })
    }

    function receive(event: MessageEvent) {
        if (event.data === 'identity') {
            clearLedger()
            void queryClient.resetQueries({ queryKey: meKey })
        } else if (event.data === 'profile') {
            void queryClient.invalidateQueries({ queryKey: meKey })
        }
    }
    channel?.addEventListener('message', receive)
    window.addEventListener('focus', verify)
    return () => {
        channel?.removeEventListener('message', receive)
        window.removeEventListener('focus', verify)
    }
}

/** 登录或注册返回的会话直接复用，取消尚未完成的身份检查。 */
export function acceptAccount(account: AuthSession) {
    void queryClient.cancelQueries({ queryKey: meKey })
    queryClient.setQueryData(meKey, account)
    channel?.postMessage('identity')
}

/** 首次访问没有 Cookie 属于正常未登录状态，临时网络错误交给页面重试。 */
export function useAccount() {
    return useQuery({
        queryKey: meKey,
        queryFn: async ({ signal }) => {
            try {
                return await auth.getMe(signal)
            } catch (error) {
                const failure = error as ApiFailure
                if (!sessionInvalid(failure)) throw error
                if (!signal.aborted) {
                    clearLedger(failure.errorCode === 'AUTH_REQUIRED' ? undefined : failure.message)
                }
                return null
            }
        },
        refetchOnReconnect: 'always',
    })
}

/** 读取认证入口已恢复的当前资料，菜单不单独发送请求。 */
export function useCurrentUser() {
    return useQuery<AuthSession | null>({ queryKey: meKey, enabled: false }).data?.user
}

function useAccountSession() {
    const session = useSession(state => state.session)
    if (session?.mode !== 'account') throw new Error('请先登录账号')
    return session
}

function finishLogout(signal: AbortSignal, notice?: string) {
    if (signal.aborted) return
    void queryClient.cancelQueries({ queryKey: meKey })
    queryClient.setQueryData(meKey, null)
    clearLedger(notice)
    channel?.postMessage('identity')
}

/** 修改昵称后同步菜单和其他标签页，不清空账本。 */
export function useUpdateProfile() {
    const { credential } = useAccountSession()
    return useMutation({
        mutationFn: (input: UpdateProfileRequest) => auth.updateProfile(credential, input),
        onSuccess(user) {
            if (credential.aborted) return
            void queryClient.cancelQueries({ queryKey: meKey })
            queryClient.setQueryData<AuthSession>(meKey, old => old && { ...old, user })
            channel?.postMessage('profile')
        },
    })
}

/** 原密码校验失败保留登录，成功后所有设备重新登录。 */
export function useChangePassword() {
    const { credential } = useAccountSession()
    return useMutation({
        gcTime: 0,
        mutationFn: (input: ChangePasswordRequest) => auth.changePassword(credential, input),
        onSuccess: () => finishLogout(credential, '密码已修改，请重新登录'),
    })
}

/** 进入设备页或切回窗口时重新读取设备状态。 */
export function useDevices() {
    const { id, credential } = useAccountSession()
    return useQuery({
        queryKey: ['ledger', id, 'devices'],
        queryFn: ({ signal }) => auth.getDevices(credential, signal),
        refetchOnWindowFocus: true,
    })
}

/** 撤销指定的其他设备，仅刷新当前账号的设备列表。 */
export function useRevokeDevice() {
    const { id, credential } = useAccountSession()
    return useMutation({
        mutationFn: (target: string) => auth.revokeDevice(credential, target),
        onSettled: () => queryClient.invalidateQueries({ queryKey: ['ledger', id, 'devices'] }),
    })
}

/** 服务端确认退出后清理当前设备，网络失败保留重试入口。 */
export function useLogout() {
    const { credential } = useAccountSession()
    return useMutation({
        mutationFn: () => auth.logout(credential, false),
        onSuccess: () => finishLogout(credential),
        onError: error => { if (!credential.aborted) toast.error(error.message) },
    })
}

/** 全部退出包括当前会话。 */
export function useLogoutAll() {
    const { credential } = useAccountSession()
    return useMutation({
        mutationFn: () => auth.logout(credential, true),
        onSuccess: () => finishLogout(credential),
    })
}
