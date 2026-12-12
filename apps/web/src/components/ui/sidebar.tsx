import { cn } from "cn"

/** 固定侧栏在窄屏下复用同一导航并由布局切换到底栏。 */
export function Sidebar({ className, ...props }: React.ComponentProps<"aside">) {
    return (
        <aside
            data-slot="sidebar"
            className={cn("flex h-full flex-col bg-sidebar text-sidebar-foreground", className)}
            {...props}
        />
    )
}

/** 放置站点标识，不参与菜单滚动。 */
export function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="sidebar-header"
            data-sidebar="header"
            className={cn("flex flex-col gap-2 p-2", className)}
            {...props}
        />
    )
}

/** 承载会话状态和断开操作。 */
export function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="sidebar-footer"
            data-sidebar="footer"
            className={cn("flex flex-col gap-2 p-2", className)}
            {...props}
        />
    )
}

/** 为导航菜单保留可滚动区域。 */
export function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="sidebar-content"
            data-sidebar="content"
            className={cn(
                "no-scrollbar flex min-h-0 flex-1 flex-col gap-0 overflow-auto group-data-[collapsible=icon]:overflow-hidden",
                className
            )}
            {...props}
        />
    )
}
