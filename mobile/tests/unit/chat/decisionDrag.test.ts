// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { useTalosDecisionDrag } from '@/components/chat/useTalosDecisionDrag'

function fixture() {
    const sheet = document.createElement('section')
    sheet.className = 'talos-decision'
    const bar = document.createElement('header')
    const button = document.createElement('button')
    bar.append(button)
    sheet.append(bar)
    bar.setPointerCapture = vi.fn()
    const later = vi.fn()
    const allowed = vi.fn(() => true)
    const drag = useTalosDecisionDrag(later, allowed)
    const at = (y: number, target: Element = bar, pointerId = 1) => ({
        currentTarget: bar, target, clientY: y, clientX: 0, pointerId, button: 0, isPrimary: true,
    } as unknown as PointerEvent)
    return { sheet, button, later, allowed, drag, at }
}

describe('B9 · rinvio della richiesta', () => {
    it('rinvia una sola volta e soltanto al rilascio del puntatore iniziale', () => {
        const { sheet, drag, at, later } = fixture()
        drag.pointerdown(at(5))
        drag.pointermove(at(110))
        drag.pointerup(at(110, sheet, 2))
        expect(later).not.toHaveBeenCalled()
        drag.pointerup(at(110))
        drag.pointerup(at(110))
        expect(later).toHaveBeenCalledTimes(1)
        expect(sheet.style.translate).toBe('')
    })

    it('ignora tasti, spostamenti brevi, cancellazioni e richieste che non si possono più rinviare', () => {
        const { sheet, button, drag, at, later, allowed } = fixture()
        drag.pointerdown(at(0, button))
        drag.pointerup(at(120))
        drag.pointerdown(at(0))
        drag.pointerup(at(65))
        drag.pointerdown(at(0))
        drag.pointermove(at(150))
        drag.pointercancel(at(150))
        drag.pointerup(at(150))
        drag.pointerdown(at(0))
        allowed.mockReturnValue(false)
        drag.pointerup(at(150))
        drag.pointerdown(at(0))
        allowed.mockReturnValue(true)
        drag.pointerup(at(150))
        expect(later).not.toHaveBeenCalled()
        expect(sheet.style.translate).toBe('')
    })
})
