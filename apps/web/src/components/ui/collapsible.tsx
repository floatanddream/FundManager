import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible"

/** 控制内容可见性并同步展开状态。 */
export function Collapsible({ ...props }: CollapsiblePrimitive.Root.Props) {
    return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

/** 通过 render 为现有按钮补充展开语义。 */
export function CollapsibleTrigger({ ...props }: CollapsiblePrimitive.Trigger.Props) {
    return (
        <CollapsiblePrimitive.Trigger data-slot="collapsible-trigger" {...props} />
    )
}

/** 关联触发按钮，收起后移出键盘导航。 */
export function CollapsibleContent({ ...props }: CollapsiblePrimitive.Panel.Props) {
    return (
        <CollapsiblePrimitive.Panel data-slot="collapsible-content" {...props} />
    )
}
