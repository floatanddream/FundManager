import { ChevronUp, LogOut, Monitor, Shield, UserRound } from 'lucide-react'
import { navigate } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useCurrentUser, useLogout } from '@/queries/auth'

/** 在侧栏和窄屏页头提供账号设置与退出入口。 */
export function UserMenu({ compact = false }: { compact?: boolean }) {
    const user = useCurrentUser()
    const logout = useLogout()
    if (!user) return null

    return (
        <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" className={compact
                ? 'user-menu-trigger user-menu-compact' : 'user-menu-trigger'} />}>
                <span className="user-menu-avatar" aria-hidden="true">{Array.from(user.nickname)[0]}</span>
                {!compact && <>
                    <span className="user-menu-identity">
                        <strong>{user.nickname}</strong>
                        <span>{user.username}</span>
                    </span>
                    <ChevronUp aria-hidden="true" />
                </>}
                {compact && <span className="sr-only">账号菜单</span>}
            </DropdownMenuTrigger>
            <DropdownMenuContent side={compact ? 'bottom' : 'top'} align="end" className="min-w-44">
                <DropdownMenuItem onClick={() => navigate({ page: 'settings', tab: 'account' })}>
                    <UserRound aria-hidden="true" />个人资料
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate({ page: 'settings', tab: 'security' })}>
                    <Shield aria-hidden="true" />账号安全
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate({ page: 'settings', tab: 'devices' })}>
                    <Monitor aria-hidden="true" />登录设备
                </DropdownMenuItem>
                <DropdownMenuItem disabled={logout.isPending} onClick={() => logout.mutate()}>
                    <LogOut aria-hidden="true" />退出登录
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
