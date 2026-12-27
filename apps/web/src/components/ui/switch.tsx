import { Switch as SwitchPrimitive } from '@base-ui/react/switch'
import { cn } from 'cn'

/** 使用 Base UI 管理开关的键盘操作与选中状态。 */
export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
    return (
        <SwitchPrimitive.Root
            data-slot="switch"
            className={cn(
                'inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent bg-input',
                'outline-none transition-colors data-checked:bg-primary focus-visible:ring-3 focus-visible:ring-ring/50',
                'data-disabled:cursor-not-allowed data-disabled:opacity-50',
                className
            )}
            {...props}
        >
            <SwitchPrimitive.Thumb
                data-slot="switch-thumb"
                className={cn(
                    'pointer-events-none block size-4 translate-x-0.5 rounded-full bg-background shadow-sm',
                    'transition-transform data-checked:translate-x-4',
                )}
            />
        </SwitchPrimitive.Root>
    )
}
