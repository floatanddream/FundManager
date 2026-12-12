import * as React from "react"
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog"
import { cn } from "cn"

import { Button } from "@/components/ui/button"

/** 高风险操作须显式确认或取消。 */
export function AlertDialog({ ...props }: AlertDialogPrimitive.Root.Props) {
    return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />
}

/** 将弹窗挂载在布局容器之外。 */
export function AlertDialogPortal({ ...props }: AlertDialogPrimitive.Portal.Props) {
    return (
        <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
    )
}

/** 遮罩下的账本禁止交互。 */
export function AlertDialogOverlay({
    className,
    ...props
}: AlertDialogPrimitive.Backdrop.Props) {
    return (
        <AlertDialogPrimitive.Backdrop
            data-slot="alert-dialog-overlay"
            className={cn(
                "fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs " +
                "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
                className
            )}
            {...props}
        />
    )
}

/** 关联遮罩和焦点管理。 */
export function AlertDialogContent({
    className,
    size = "default",
    ...props
}: AlertDialogPrimitive.Popup.Props & {
    size?: "default" | "sm"    //控件尺寸(非必填)
}) {
    return (
        <AlertDialogPortal>
            <AlertDialogOverlay />
            <AlertDialogPrimitive.Popup
                data-slot="alert-dialog-content"
                data-size={size}
                className={cn(
                    "group/alert-dialog-content fixed top-1/2 left-1/2 z-50 grid w-full -translate-x-1/2 " +
                    "-translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-popover-foreground ring-1 " +
                    "ring-foreground/10 duration-100 outline-none data-[size=default]:max-w-xs " +
                    "data-[size=sm]:max-w-xs data-[size=default]:sm:max-w-sm data-open:animate-in " +
                    "data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 " +
                    "data-closed:zoom-out-95",
                    className
                )}
                {...props}
            />
        </AlertDialogPortal>
    )
}

/** 组合操作名称与影响说明。 */
export function AlertDialogHeader({
    className,
    ...props
}: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="alert-dialog-header"
            className={cn(
                "grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center " +
                "has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] " +
                "has-data-[slot=alert-dialog-media]:gap-x-4 " +
                "sm:group-data-[size=default]/alert-dialog-content:place-items-start " +
                "sm:group-data-[size=default]/alert-dialog-content:text-left " +
                "sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]",
                className
            )}
            {...props}
        />
    )
}

/** 小屏按操作顺序排列按钮。 */
export function AlertDialogFooter({
    className,
    ...props
}: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="alert-dialog-footer"
            className={cn(
                "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 " +
                "group-data-[size=sm]/alert-dialog-content:grid " +
                "group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end",
                className
            )}
            {...props}
        />
    )
}

/** 提供读屏可识别的操作名称。 */
export function AlertDialogTitle({
    className,
    ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
    return (
        <AlertDialogPrimitive.Title
            data-slot="alert-dialog-title"
            className={cn(
                "cn-font-heading text-base font-medium " +
                "sm:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2",
                className
            )}
            {...props}
        />
    )
}

/** 在确认前展示操作影响。 */
export function AlertDialogDescription({
    className,
    ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
    return (
        <AlertDialogPrimitive.Description
            data-slot="alert-dialog-description"
            className={cn(
                "text-sm text-balance text-muted-foreground md:text-pretty *:[a]:underline " +
                "*:[a]:underline-offset-3 *:[a]:hover:text-foreground",
                className
            )}
            {...props}
        />
    )
}

/** 提交成功后由调用方关闭弹窗。 */
export function AlertDialogAction({
    className,
    ...props
}: React.ComponentProps<typeof Button>) {
    return (
        <Button
            data-slot="alert-dialog-action"
            className={cn(className)}
            {...props}
        />
    )
}

/** 取消时不触发提交。 */
export function AlertDialogCancel({
    className,
    variant = "outline",
    size = "default",
    ...props
}: AlertDialogPrimitive.Close.Props &
    Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
    return (
        <AlertDialogPrimitive.Close
            data-slot="alert-dialog-cancel"
            className={cn(className)}
            render={<Button variant={variant} size={size} />}
            {...props}
        />
    )
}
