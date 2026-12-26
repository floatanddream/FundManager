import { useState } from 'react'
import type { OverlapView } from '@fundmanager/contracts'
import { IndustryChart } from '@/components/industry/IndustryChart'
import { Card } from '@/components/ui/card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { LedgerSession } from '@/stores/session'
import { useAssetOverlap } from '@/queries/asset-overlap'
import { DisclosureDialog } from './DisclosureDialog'
import { OverlapPanel } from './OverlapPanel'

/** 两栏共用披露范围，切换收益区间时保留当前报告和展开状态。 */
export function HoldingsBreakdown({ session }: { session: LedgerSession }) {
    const [view, setView] = useState<OverlapView>('full')
    const overlap = useAssetOverlap(session, view)
    return (
        <section className="@container min-w-0 space-y-4" aria-label="持仓穿透">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold">持仓穿透</h2>
                <ToggleGroup className="segmented-tabs" value={[view]} size="sm" aria-label="持仓报告范围"
                    onValueChange={([next]) => {
                        if (next === 'full' || next === 'latest') setView(next)
                    }}>
                    <ToggleGroupItem value="full">最近完整持仓</ToggleGroupItem>
                    <ToggleGroupItem value="latest">最新季度</ToggleGroupItem>
                </ToggleGroup>
            </div>
            {overlap.data && overlap.data.fundCount > 0 && <DisclosureDialog key={view} data={overlap.data} />}
            <div className="grid grid-cols-1 items-start gap-5 @[62rem]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <Card className="panel-card">
                    <IndustryChart session={session} view={view} />
                </Card>
                <OverlapPanel key={view} query={overlap} />
            </div>
        </section>
    )
}
