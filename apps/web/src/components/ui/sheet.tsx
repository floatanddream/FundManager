import type { ComponentProps } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { cn } from 'cn'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogOverlay, DialogPortal, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog'

/** 使用对话框的焦点管理，在屏幕右侧展示可滚动内容。 */
function SheetContent({ className, children, ...props }: DialogPrimitive.Popup.Props) {
    return (
        <DialogPortal>
            <DialogOverlay />
            <DialogPrimitive.Popup
                data-slot="sheet-content"
                className={cn(
                    'fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col gap-4 overflow-hidden',
                    'border-l bg-popover p-5 text-popover-foreground shadow-lg outline-none',
                    className,
                )}
                {...props}
            >
                {children}
                <DialogPrimitive.Close render={<Button variant="ghost" size="icon-sm" className="absolute top-4 right-4" />}>
                    <XIcon aria-hidden="true" />
                    <span className="sr-only">关闭消息抽屉</span>
                </DialogPrimitive.Close>
            </DialogPrimitive.Popup>
        </DialogPortal>
    )
}

/** 为抽屉标题区提供与内容一致的间距。 */
function SheetHeader({ className, ...props }: ComponentProps<'div'>) {
    return <div className={cn('flex flex-col gap-2 pr-8', className)} {...props} />
}

export {
    Dialog as Sheet,
    DialogTrigger as SheetTrigger,
    DialogTitle as SheetTitle,
    DialogDescription as SheetDescription,
    SheetContent,
    SheetHeader,
}
