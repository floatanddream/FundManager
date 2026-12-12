import type { ComponentProps } from 'react'
import { Tooltip } from '@base-ui/react/tooltip'
import { Button } from '@/components/ui/button'

/** 纯图标操作用同一段文字提供按钮名称和鼠标、键盘提示。 */
export function IconButton({ 'aria-label': label, ...props }: ComponentProps<typeof Button> & {
    'aria-label': string    //同时用于朗读和悬停提示(必填)
}) {
    return (
        <Tooltip.Root>
            <Tooltip.Trigger
                delay={300}
                render={<Button type="button" variant="ghost" size="icon" aria-label={label} {...props} />}
            />
            <Tooltip.Portal>
                <Tooltip.Positioner sideOffset={6} className="z-[70]">
                    <Tooltip.Popup className="rounded-md bg-foreground px-2.5 py-1.5 text-xs text-background shadow-md">
                        {label}
                    </Tooltip.Popup>
                </Tooltip.Positioner>
            </Tooltip.Portal>
        </Tooltip.Root>
    )
}
