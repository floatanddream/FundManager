import { useEffect, useState } from 'react'
import { Bookmark, Check, ChevronDown, RotateCcw, Search, X } from 'lucide-react'
import type { FundFilterTag, FundFiltersResponse, FundListQuery } from '@fundmanager/contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'

const groups = [
    { key: 'types', title: '类型' },
    { key: 'industries', title: '行业' },
    { key: 'concepts', title: '概念' },
] as const

interface FilterProps {
    query: FundListQuery    //地址栏中的筛选状态(必填)

    options?: FundFiltersResponse    //加载期间仍可搜索(非必填)

    update: (patch: FundListQuery) => void    //只更新变化的条件(必填)

    onRepeatSearch: () => void    //条件未改变时重新读取列表(必填)
}

/** 输入时延迟搜索，点击搜索或回车时立即提交。 */
export function FundFilters({ query, options, update, onRepeatSearch }: FilterProps) {
    const [keyword, setKeyword] = useState(query.keyword)
    const [text, setText] = useState(query.keyword ?? '')
    const [composing, setComposing] = useState(false)
    // 地址变化时同步草稿，保留输入框节点和键盘焦点。
    if (keyword !== query.keyword) {
        setKeyword(query.keyword)
        setText(query.keyword ?? '')
    }

    useEffect(() => {
        if (composing || text.trim() === query.keyword) return
        const timer = window.setTimeout(() => update({ keyword: text.trim() }), 300)
        return () => window.clearTimeout(timer)
    }, [text, composing, query.keyword, update])

    const choices = {
        types: options?.types.map((name) => ({ tagCode: name, tagName: name })) ?? [],
        industries: options?.industries ?? [],
        concepts: options?.concepts ?? [],
    }
    const selected = groups.flatMap(({ key }) => (query[key] ?? []).map((code) => ({
        key, code, label: choices[key].find((item) => item.tagCode === code)?.tagName ?? code,
    })))

    function clear() {
        setText('')
        update({ keyword: '', heldOnly: false, types: [], industries: [], concepts: [] })
    }

    return (
        <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
                <form role="search" className="relative flex basis-full items-center gap-2 lg:min-w-64 lg:flex-1"
                    onSubmit={(event) => {
                        event.preventDefault()
                        if (composing) return
                        const value = text.trim()
                        if (value === query.keyword && query.page === 1) onRepeatSearch()
                        else update({ keyword: value })
                    }}>
                    <Input aria-label="搜索基金" className="h-9 min-w-0 flex-1 pr-9" maxLength={100}
                        onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
                        placeholder="基金代码、名称或拼音" value={text} onChange={(event) => setText(event.target.value)} />
                    {text && (
                        <Button type="button" variant="ghost" size="icon-sm" aria-label="清空搜索" className="absolute right-12"
                            onClick={() => { setText(''); update({ keyword: '' }) }}>
                            <X aria-hidden />
                        </Button>
                    )}
                    <Button type="submit" size="icon-lg" aria-label="立即搜索">
                        <Search aria-hidden />
                    </Button>
                </form>
                {groups.map(({ key, title }) => (
                    <FilterMenu key={key} title={title} items={choices[key]} values={query[key] ?? []}
                        onChange={(values) => update({ [key]: values })} />
                ))}
                <Button variant={query.heldOnly ? 'default' : 'outline'} className="h-9 max-sm:flex-1 max-sm:px-2"
                    aria-pressed={query.heldOnly} onClick={() => update({ heldOnly: !query.heldOnly })}>
                    <Bookmark aria-hidden />只看持有
                </Button>
            </div>
            {(selected.length > 0 || query.heldOnly || text) && (
                <div className="flex flex-wrap items-center gap-1.5">
                    {selected.map(({ key, code, label }) => (
                        <Button key={key + code} size="sm" variant="secondary" aria-label={'移除' + label}
                            onClick={() => update({ [key]: query[key]?.filter((value) => value !== code) })}>
                            {label}<X aria-hidden />
                        </Button>
                    ))}
                    <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" onClick={clear}>
                        <RotateCcw aria-hidden />重置筛选
                    </Button>
                </div>
            )}
        </div>
    )
}

function FilterMenu({ title, items, values, onChange }: {
    title: string

    items: FundFilterTag[]

    values: string[]

    onChange: (values: string[]) => void
}) {
    const [search, setSearch] = useState('')
    const visible = items.filter((item) => item.tagName.toLowerCase().includes(search.trim().toLowerCase()))
    return (
        <Popover onOpenChange={(open) => { if (!open) setSearch('') }}>
            <PopoverTrigger render={<Button variant="outline" className="h-9 max-sm:flex-1 max-sm:px-2" />}>
                {title}{values.length > 0 && <span className="text-primary">{values.length}</span>}
                <ChevronDown className="text-muted-foreground" aria-hidden />
            </PopoverTrigger>
            <PopoverContent align="start" className="max-w-[90vw]">
                <div className="flex items-center justify-between px-1">
                    <PopoverTitle>{title} · 可多选</PopoverTitle>
                    <Button variant="ghost" size="sm" disabled={!values.length} onClick={() => onChange([])}>清空</Button>
                </div>
                <Input placeholder={'搜索' + title} aria-label={'搜索' + title}
                    value={search} onChange={(event) => setSearch(event.target.value)} />
                <div className="grid max-h-[min(40dvh,18rem)] gap-0.5 overflow-y-auto">
                    {visible.map(({ tagCode, tagName }) => {
                        const checked = values.includes(tagCode)
                        const toggle = () => onChange(checked ? values.filter((v) => v !== tagCode) : [...values, tagCode])
                        return (
                            <Button variant="ghost" className="justify-between aria-pressed:bg-primary/10 aria-pressed:text-primary"
                                key={tagCode} aria-pressed={checked} onClick={toggle}>
                                {tagName}{checked && <Check aria-hidden />}
                            </Button>
                        )
                    })}
                    {!visible.length && <p className="py-4 text-center text-muted-foreground">暂无匹配{title}</p>}
                </div>
            </PopoverContent>
        </Popover>
    )
}
