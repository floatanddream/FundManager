import { expect, test } from 'vitest'
import type { FundEventsResponse } from '@fundmanager/contracts'
import { buildFundEventMarkers } from './FundEventMarkers'

test('年线合并同年分红和折算，保留原日期并排除查询区间之前的公告', () => {
    const events: FundEventsResponse = {
        fundCode: '161725', status: 'ready', updatedAt: null,
        dividends: [{
            exDate: '2021-12-31', recordDate: '2021-12-31', paymentDate: '2022-01-05', cashPerShare: 0.045, status: 'paid',
        }],
        splits: [{ date: '2021-01-04', kind: '份额折算', ratio: '1:1.0054' }],
    }
    const points = [{ date: '2021-12-31', value: 1.2 }]
    const [marker] = buildFundEventMarkers(points, events, 'year')
    expect(marker.label).toBe('分折')
    expect(marker.details.join(' ')).toContain('2021-01-04')
    expect(buildFundEventMarkers(points, events, 'year', { period: '1m' })[0].label).toBe('分')
})
