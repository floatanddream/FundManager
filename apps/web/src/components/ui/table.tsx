import type { HTMLAttributes, ThHTMLAttributes, TdHTMLAttributes } from 'react'
import { cn } from 'cn'

/** 在窄屏用外层容器支持横向滚动，内部保留表格语义。 */
function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
    return (
        <div data-slot="table-container" className="relative w-full overflow-x-auto">
            <table
                data-slot="table"
                className={cn('w-full caption-bottom text-sm', className)}
                {...props}
            />
        </div>
    )
}

/** 保留原生表头区并统一表头分隔线。 */
function TableHeader({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
    return <thead data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />
}

/** 保留原生表体语义和末行分隔线样式。 */
function TableBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
    return <tbody data-slot="table-body" className={cn('[&_tr:last-child]:border-0', className)} {...props} />
}

/** 按选中和指针悬停状态呈现行样式，同时保留原生行属性。 */
function TableRow({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
    return (
        <tr
            data-slot="table-row"
            className={cn('hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors', className)}
            {...props}
        />
    )
}

/** 保留原生表头单元格属性，供列标题声明对齐和范围。 */
function TableHead({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
    return (
        <th
            data-slot="table-head"
            className={cn(
                'text-muted-foreground h-10 px-3 text-left align-middle font-medium whitespace-nowrap',
                '[&:has([role=checkbox])]:pr-0',
                className,
            )}
            {...props}
        />
    )
}

/** 保留表格单元格原生属性，支持调用方控制对齐。 */
function TableCell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
    return (
        <td
            data-slot="table-cell"
            className={cn('px-3 py-3 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0', className)}
            {...props}
        />
    )
}

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow }
