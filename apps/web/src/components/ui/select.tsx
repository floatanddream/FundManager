import * as React from "react"
import { Select as SelectPrimitive } from "@base-ui/react/select"
import { cn } from "cn"

import { ChevronDownIcon, CheckIcon, ChevronUpIcon } from "lucide-react"

/** 使用 items 映射选项文案，回调仍返回业务值。 */
export const Select = SelectPrimitive.Root

/** 选中值优先展示选项对应的文案。 */
export function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
    return (
        <SelectPrimitive.Value
            data-slot="select-value"
            className={cn("flex flex-1 text-left", className)}
            {...props}
        />
    )
}

/** 保留键盘焦点样式和展开指示。 */
export function SelectTrigger({
    className,
    size = "default",
    children,
    ...props
}: SelectPrimitive.Trigger.Props & {
    size?: "sm" | "default"    //控件尺寸(非必填)
}) {
    return (
        <SelectPrimitive.Trigger
            data-slot="select-trigger"
            data-size={size}
            className={cn(
                "flex w-fit items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent " +
                "py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none " +
                "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 " +
                "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive " +
                "aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground " +
                "data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] " +
                "*:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex " +
                "*:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 " +
                "dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 " +
                "dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 " +
                "[&_svg:not([class*='size-'])]:size-4",
                className
            )}
            {...props}
        >
            {children}
            <SelectPrimitive.Icon
                render={
                    <ChevronDownIcon
                        className="pointer-events-none size-4 text-muted-foreground"
                    />
                }
            />
        </SelectPrimitive.Trigger>
    )
}

/** 列表挂载到浮层并根据视口调整位置。 */
export function SelectContent({
    className,
    children,
    side = "bottom",
    sideOffset = 4,
    align = "center",
    alignOffset = 0,
    alignItemWithTrigger = false,
    ...props
}: SelectPrimitive.Popup.Props &
    Pick<
        SelectPrimitive.Positioner.Props,
        "align" | "alignOffset" | "side" | "sideOffset" | "alignItemWithTrigger"
    >) {
    return (
        <SelectPrimitive.Portal>
            <SelectPrimitive.Positioner
                side={side}
                sideOffset={sideOffset}
                align={align}
                alignOffset={alignOffset}
                alignItemWithTrigger={alignItemWithTrigger}
                className="isolate z-50"
            >
                <SelectPrimitive.Popup
                    data-slot="select-content"
                    data-align-trigger={alignItemWithTrigger}
                    className={cn(
                        "cn-menu-target cn-menu-translucent relative isolate z-50 max-h-(--available-height) " +
                        "w-(--anchor-width) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto " +
                        "rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 " +
                        "data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 " +
                        "data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 " +
                        "data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 " +
                        "data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 " +
                        "data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
                        className
                    )}
                    {...props}
                >
                    <SelectScrollUpButton />
                    <SelectPrimitive.List className="p-1">{children}</SelectPrimitive.List>
                    <SelectScrollDownButton />
                </SelectPrimitive.Popup>
            </SelectPrimitive.Positioner>
        </SelectPrimitive.Portal>
    )
}

/** 选中项显示勾选标记，支持键盘定位。 */
export function SelectItem({
    className,
    children,
    ...props
}: SelectPrimitive.Item.Props) {
    return (
        <SelectPrimitive.Item
            data-slot="select-item"
            className={cn(
                "data-selected:bg-accent data-selected:text-primary " +
                "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1.5 pr-8 pl-1.5 text-sm " +
                "outline-hidden select-none focus:bg-accent focus:text-accent-foreground " +
                "not-data-[variant=destructive]:focus:**:text-accent-foreground " +
                "data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none " +
                "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex " +
                "*:[span]:last:items-center *:[span]:last:gap-2",
                className
            )}
            {...props}
        >
            <SelectPrimitive.ItemText className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">
                {children}
            </SelectPrimitive.ItemText>
            <SelectPrimitive.ItemIndicator
                render={
                    <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />
                }
            >
                <CheckIcon
                    className="pointer-events-none"
                />
            </SelectPrimitive.ItemIndicator>
        </SelectPrimitive.Item>
    )
}

/** 在同一列表内区分常用和自定义选项。 */
export function SelectSeparator({
    className,
    ...props
}: SelectPrimitive.Separator.Props) {
    return (
        <SelectPrimitive.Separator
            data-slot="select-separator"
            className={cn("pointer-events-none mx-1.5 my-1 h-px bg-border", className)}
            {...props}
        />
    )
}

/** 选项超出上方时允许连续滚动。 */
export function SelectScrollUpButton({
    className,
    ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpArrow>) {
    return (
        <SelectPrimitive.ScrollUpArrow
            data-slot="select-scroll-up-button"
            className={cn(
                "top-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
                className
            )}
            {...props}
        >
            <ChevronUpIcon
            />
        </SelectPrimitive.ScrollUpArrow>
    )
}

/** 选项超出下方时允许连续滚动。 */
export function SelectScrollDownButton({
    className,
    ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownArrow>) {
    return (
        <SelectPrimitive.ScrollDownArrow
            data-slot="select-scroll-down-button"
            className={cn(
                "bottom-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
                className
            )}
            {...props}
        >
            <ChevronDownIcon
            />
        </SelectPrimitive.ScrollDownArrow>
    )
}
