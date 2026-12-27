import { useState, type ComponentProps } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** 密码默认隐藏，保留输入框的自动填充和校验属性。 */
export function PasswordInput({ className, ...props }: ComponentProps<'input'>) {
    const [visible, setVisible] = useState(false)
    return (
        <div className="relative">
            <Input {...props} className={['pr-10', className].filter(Boolean).join(' ')} type={visible ? 'text' : 'password'} />
            <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-label={visible ? '隐藏密码' : '显示密码'}
                aria-pressed={visible}
                disabled={props.disabled}
                onClick={() => setVisible(!visible)}
            >
                {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </Button>
        </div>
    )
}
