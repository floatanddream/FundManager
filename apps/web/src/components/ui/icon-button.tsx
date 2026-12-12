import type { ComponentProps } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'
import { Button } from '@/components/ui/button'

/** 纯图标操作用同一段文字提供按钮名称和鼠标、键盘提示。 */
export function IconButton({ 'aria-label': label, ...props }: ComponentProps<typeof Button> & {
    'aria-label': string    //同时用于朗读和悬停提示(必填)
}) {
    return (
        <Tooltip>
            <TooltipTrigger
                delay={300}
                render={<Button type="button" variant="ghost" size="icon" aria-label={label} {...props} />}
            />
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    )
}
