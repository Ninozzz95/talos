import { describe, expect, it } from 'vitest'
import { talosSortChipClass } from '@/lib/sortChip'

/** The filter around these chips asks for 48 px and the chip asked for 44: which one won depended on the order of the CSS. */
describe('talosSortChipClass', () => {
    it('asks for the 48 px touch height, selected or not', () => {
        for (const selected of [true, false]) {
            const classes = talosSortChipClass(selected).split(' ')
            expect(classes).toContain('min-h-touch')
            expect(classes).not.toContain('min-h-11')
        }
    })
})
