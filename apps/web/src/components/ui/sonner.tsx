import { useEffect, useState, type ComponentProps } from 'react'
import { Toaster as Sonner } from 'sonner'
import { buttonVariants } from './button'

/** 在窄屏将预警放在顶部中央，宽屏放在右上角。 */
function Toaster(props: ComponentProps<typeof Sonner>) {
    const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches)

    useEffect(() => {
        const smallScreen = window.matchMedia('(max-width: 640px)')
        const update = () => setMobile(smallScreen.matches)
        smallScreen.addEventListener('change', update)
        return () => smallScreen.removeEventListener('change', update)
    }, [])

    return (
        <Sonner position={mobile ? 'top-center' : 'top-right'} visibleToasts={3} duration={6000} closeButton
            toastOptions={{
                unstyled: true,
                closeButtonAriaLabel: '关闭通知',
                classNames: {
                    toast: 'flex w-full items-center gap-2 rounded-xl border border-border bg-popover p-3 pl-4 ' +
                        'font-sans text-popover-foreground shadow-lg data-[expanded=false]:data-[front=false]:[&>*]:opacity-0',
                    content: 'min-w-0 flex-1 space-y-1',
                    title: 'text-sm leading-5 font-semibold',
                    description: 'text-xs leading-4 text-muted-foreground tabular-nums',
                    actionButton: buttonVariants({ size: 'sm' }),
                    closeButton: buttonVariants({ variant: 'ghost', size: 'icon-sm', className: 'order-last text-muted-foreground' }),
                },
            }}
            {...props} />
    )
}

export { Toaster }
