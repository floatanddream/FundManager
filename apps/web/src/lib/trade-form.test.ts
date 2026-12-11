import { describe, expect, it } from 'vitest'
import { validateTradeDraft } from './trade-form'

describe('validateTradeDraft', () => {
    it('trims text and keeps fractional shares and eight digit unit price', () => {
        const result = validateTradeDraft({
            fundCode: ' 001557 ',
            fundName: ' 天弘中证500指数增强C ',
            date: '2026-12-09',
            shares: '0.123456',
            nav: '1.23456789',
            fee: '0.01',
        }, 'buy')

        expect(result.error).toBe('')
        expect(result.trade).toEqual({
            fundCode: '001557',
            fundName: '天弘中证500指数增强C',
            type: 'buy',
            date: '2026-12-09',
            shares: 0.123456,
            nav: 1.23456789,
            fee: 0.01,
        })
    })

    it.each([
        { field: 'fundName', value: '' },
        { field: 'date', value: '2026-02-30' },
        { field: 'shares', value: '0' },
        { field: 'shares', value: '1.1234567' },
        { field: 'shares', value: 'NaN' },
        { field: 'nav', value: '0' },
        { field: 'nav', value: 'Infinity' },
        { field: 'nav', value: '1.123456789' },
        { field: 'fee', value: '-0.01' },
        { field: 'fee', value: '0.001' },
    ] as const)('rejects invalid $field input', ({ field, value }) => {
        const draft = {
            fundCode: '001557',
            fundName: '天弘中证500指数增强C',
            date: '2026-12-09',
            shares: '1.000000',
            nav: '1.23456789',
            fee: '0.01',
            [field]: value,
        }

        expect(validateTradeDraft(draft, 'sell').trade).toBeNull()
    })
})
