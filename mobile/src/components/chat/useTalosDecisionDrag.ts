import { talosMotionConsentito } from '@/composables/useTalosCalmMotion'

/** Only the header of a deferrable request can be pulled down. No decision is granted here. */
export function useTalosDecisionDrag(later: () => void, enabled: () => boolean) {
    let drag: { pointer: number, x: number, y: number, sheet: HTMLElement, motion: boolean } | undefined

    function pointerdown(event: PointerEvent) {
        if (drag || !enabled() || !event.isPrimary || event.button !== 0) return
        if (!(event.currentTarget instanceof HTMLElement) || !(event.target instanceof Element)) return
        if (event.target.closest('button, a, input, [role="button"]')) return

        const sheet = event.currentTarget.closest<HTMLElement>('.talos-decision')
        if (!sheet) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag = {
            pointer: event.pointerId, x: event.clientX, y: event.clientY, sheet,
            motion: talosMotionConsentito(sheet, '--talos-motion-calm-sheet-exit'),
        }
        sheet.classList.add('td-dragging')
    }

    function pointermove(event: PointerEvent) {
        if (!drag?.motion || drag.pointer !== event.pointerId) return
        drag.sheet.style.translate = `0 ${Math.max(0, event.clientY - drag.y) * 0.66}px`
    }

    function release(event: PointerEvent, cancelled: boolean) {
        if (!drag || drag.pointer !== event.pointerId) return
        const { sheet, x, y } = drag
        drag = undefined
        sheet.classList.remove('td-dragging')
        sheet.style.translate = ''
        const distance = event.clientY - y
        if (!cancelled && enabled() && distance >= 90 && distance > Math.abs(event.clientX - x)) later()
    }

    return {
        pointerdown, pointermove,
        pointerup: (event: PointerEvent) => release(event, false),
        pointercancel: (event: PointerEvent) => release(event, true),
        lostpointercapture: (event: PointerEvent) => release(event, true),
    }
}
