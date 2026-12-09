/**
 * Come si racconta un download, nelle due stanze che lo mostrano (bozzetto 0.1.52, `phaseText`, `dlBar`, `dlMeta`):
 * la riga «In arrivo» dei miei modelli e la scheda del repository. Una sola copia delle parole, perché le due stanze
 * non devono mai dire due cose diverse dello stesso trasferimento.
 */
import type { TalosTransferItem } from '@/services/modelTransfer'
import { talosFormatBytes } from '@/lib/models/presentation'
import { talosEtaMinutes, talosTransferFailureKind } from '@/lib/models/localModelsPage'
import type { TalosMessageParameters } from '@/i18n/contracts'

type Translate = (key: string, params?: TalosMessageParameters) => string
export type TalosLmpTransfer = Pick<TalosTransferItem,
    'id' | 'phase' | 'repo' | 'revision' | 'paths' | 'modelName' | 'haveBytes' | 'totalBytes' | 'failure' | 'resumable'>

export function talosLmpPercent(item: Pick<TalosLmpTransfer, 'haveBytes' | 'totalBytes'>): number {
    if (!(item.totalBytes > 0)) return 0
    return Math.max(0, Math.min(100, Math.round(item.haveBytes / item.totalBytes * 100)))
}

/** Le fasi senza misura (in attesa, controllo, salvataggio del punto di ripresa) hanno la barra che scorre. */
export function talosLmpIndeterminate(item: Pick<TalosLmpTransfer, 'phase'>): boolean {
    return item.phase === 'queued' || item.phase === 'waiting' || item.phase === 'verifying' || item.phase === 'pausing'
}

export function talosLmpPhaseText(item: TalosLmpTransfer, t: Translate, locale: string): string {
    switch (item.phase) {
        case 'waiting':
        case 'queued': return t('localModelsPage.phQueued')
        case 'running': return t('localModelsPage.phRunning')
        case 'pausing': return t('localModelsPage.phPausing')
        case 'paused': return t('localModelsPage.phPaused')
        case 'verifying': return t('localModelsPage.phVerifying')
        default:
            return talosTransferFailureKind(item.failure) === 'space'
                ? t('localModelsPage.phFailedSpace', { s: talosFormatBytes(Math.max(0, item.totalBytes - item.haveBytes), locale) })
                : t('localModelsPage.phFailedNet')
    }
}

export function talosLmpOfTotal(item: TalosLmpTransfer, t: Translate, locale: string): string {
    return `${t('localModelsPage.ofTot', { a: talosFormatBytes(item.haveBytes, locale), b: talosFormatBytes(item.totalBytes, locale) })} · ${talosLmpPercent(item)}%`
}

/**
 * Il tempo che manca, misurato: il primo campione di ogni download resta qui finché la pagina vive. Senza due campioni
 * a qualche secondo di distanza non si dice niente, perché un tempo inventato è peggio di nessun tempo.
 */
const primi = new Map<string, { bytes: number, at: number }>()
export function talosLmpEta(item: TalosLmpTransfer, t: Translate, now = Date.now()): string {
    if (item.phase !== 'running') { primi.delete(item.id); return '' }
    const first = primi.get(item.id) ?? null
    if (!first) { primi.set(item.id, { bytes: item.haveBytes, at: now }); return '' }
    const minutes = talosEtaMinutes(first, { bytes: item.haveBytes, at: now }, item.totalBytes)
    return minutes === null ? '' : t('localModelsPage.eta', { m: minutes })
}

/** La pausa ha senso finché scorre; la ripresa quando è ferma e si può riprendere. */
export function talosLmpCanPause(item: Pick<TalosLmpTransfer, 'phase'>): boolean {
    return item.phase === 'running' || item.phase === 'queued' || item.phase === 'waiting'
}
export function talosLmpCanResume(item: Pick<TalosLmpTransfer, 'phase' | 'resumable'>): boolean {
    return item.resumable && (item.phase === 'paused' || item.phase === 'failed')
}
