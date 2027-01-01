// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'

const servizi = vi.hoisted(() => ({ android: true, salva: vi.fn(), condividi: vi.fn() }))
vi.mock('@/services/nativeFileRemoti', () => ({ nativoFileRemoti: () => (servizi.android ? {} : null) }))
vi.mock('@/services/saveVaultFileToDevice', () => ({ saveTalosRemoteFileToDevice: servizi.salva }))
vi.mock('@/services/openVaultFile', async (vero) => ({ ...await vero<typeof import('@/services/openVaultFile')>(), shareTalosRemoteFile: servizi.condividi }))

vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({ attachments: { hydrateText: vi.fn(async () => 'dal vault'), previewBytes: vi.fn(async () => null) } }),
}))

import TalosMobileAttachmentPreviewSheet from '@/components/chat/TalosMobileAttachmentPreviewSheet.vue'
import type { AnteprimaDalPc, StatoFileRemoto } from '@/lib/remoto/fileRemoti'

/*
 * ⛔ Owner 26/10/2026: «dalla chat il file ordini dal pad si deve poter aprire se ci clicco sopra». Lo stesso foglio serve la chat (dal
 * vault) e la sessione del PC (`carica` = `ponte.anteprimaFile`): il testo, oppure una frase che dice perché no, mai un foglio muto.
 */
const allegato = {
    id: 'r4file:0:allegati/ordini-dal-pad-2.csv', vault_file_id: '', grant_id: '', display_name: 'ordini-dal-pad-2.csv',
    media_type: 'text/csv', size_bytes: 0, permissions: ['model.read'] as const, grant_status: 'active' as const,
}
function monta(carica: () => Promise<AnteprimaDalPc>) {
    return mount(TalosMobileAttachmentPreviewSheet, { attachTo: document.body, props: { attachment: allegato, carica }, global: { stubs: { teleport: true } } })
}

describe('TalosMobileAttachmentPreviewSheet, sessione del PC', () => {
    it('ALL-APRI-M13 il testo letto dal PC si mostra com\'è', async () => {
        const w = monta(async () => ({ esito: 'testo', testo: 'id,pezzi\n1,40\n', mime: 'text/csv' }))
        await flushPromises()
        expect(w.get('[data-testid="talos-message-attachment-preview-text"]').text()).toBe('id,pezzi\n1,40')
        w.unmount()
    })

    it('ALL-APRI-M14 un file che non c\'è più, uno da non mostrare o un guasto lo dicono, ognuno col suo perché', async () => {
        const assente = monta(async () => ({ esito: 'assente' }))
        await flushPromises()
        expect(assente.text()).toContain('This file is no longer on the computer.')
        assente.unmount()
        for (const esito of [async () => ({ esito: 'non-mostrabile' as const }), async () => ({ esito: 'ambiguo' as const }), async () => { throw new Error('DISCONNECTED') }]) {
            const w = monta(esito)
            await flushPromises()
            expect(w.text()).toContain('This file can’t be shown here. It stays on the computer.')
            w.unmount()
        }
    })
})

/*
 * ⛔ Owner 30/12/2026 («Sì, salva e condividi»): sotto il file del PC, «Salva» e «Condividi». Uno scarico solo per tutte e due le
 * azioni, con l'avanzamento e «Annulla»; ogni guasto dice il suo perché, mai un codice.
 */
const testo = async () => ({ esito: 'testo' as const, testo: 'id,pezzi\n', mime: 'text/csv' })
const nonMostrabile = async () => ({ esito: 'non-mostrabile' as const })
const COPIA = { percorsoLocale: '/cache/remoto-file/k1.bin', mime: 'application/pdf', eseguibile: false, nome: 'ordini-dal-pad-2.csv' }
const errore = (code: string) => Object.assign(new Error(code), { code })
type Scarica = (o: { segnale: AbortSignal; onStato: (s: StatoFileRemoto) => void }) => Promise<typeof COPIA>

async function conAzioni(scarica: Scarica, carica: () => Promise<AnteprimaDalPc> = nonMostrabile, nome = allegato.display_name) {
    // il Teleport VERO: quello finto delle prove rinasce a ogni disegno del foglio (all'apertura ne fa uno) e perde lo stato dei pulsanti
    const foglio = mount(TalosMobileAttachmentPreviewSheet, { attachTo: document.body, props: { attachment: { ...allegato, display_name: nome }, carica, scarica } })
    const w = Object.assign(new DOMWrapper(document.body), { unmount: () => foglio.unmount() })
    await flushPromises(); await vi.dynamicImportSettled(); await flushPromises()
    const premi = async (id: string) => { await w.get(`[data-testid="talos-pc-file-${id}"]`).trigger('click'); await flushPromises(); await vi.dynamicImportSettled(); await flushPromises() }
    const ha = (id: string) => w.find(`[data-testid="talos-pc-file-${id}"]`).exists()
    return { w, premi, ha }
}

describe('TalosMobileAttachmentPreviewSheet, «Salva» e «Condividi»', () => {
    beforeEach(() => {
        servizi.android = true
        servizi.salva.mockReset().mockResolvedValue({ status: 'saved', delivery: 'android-saf', bytesWritten: 7, displayName: 'ordini (1).csv' })
        servizi.condividi.mockReset().mockResolvedValue('shared')
    })

    it('SALVA-F1 i pulsanti ci sono col testo e quando l\'anteprima non si può mostrare o è fallita', async () => {
        for (const carica of [testo, nonMostrabile, async () => { throw errore('DISCONNECTED') }]) {
            const { w, ha } = await conAzioni(async () => COPIA, carica)
            expect([ha('save'), ha('share')]).toEqual([true, true])
            expect(w.text()).not.toContain('It stays on the computer')
            w.unmount()
        }
    })

    it('SALVA-F2 non ci sono se il file non c\'è più, se è ambiguo, fuori da Android, durante la lettura e per gli allegati del telefono', async () => {
        for (const carica of [async () => ({ esito: 'assente' as const }), async () => ({ esito: 'ambiguo' as const }), () => new Promise<AnteprimaDalPc>(() => {})]) {
            const { w, ha } = await conAzioni(async () => COPIA, carica)
            expect([ha('save'), ha('share')]).toEqual([false, false])
            w.unmount()
        }
        servizi.android = false
        const fuori = await conAzioni(async () => COPIA)
        expect(fuori.ha('save')).toBe(false)
        fuori.w.unmount()
        servizi.android = true
        const telefono = mount(TalosMobileAttachmentPreviewSheet, { props: { attachment: allegato }, global: { stubs: { teleport: true } } })
        await flushPromises(); await vi.dynamicImportSettled(); await flushPromises()
        expect(telefono.find('[data-testid="talos-pc-file-save"]').exists()).toBe(false)
        telefono.unmount()
    })

    it('SALVA-F3 salva, poi condivide: uno scarico solo, e il nome salvato si dice', async () => {
        const scarica = vi.fn<Scarica>(async () => COPIA)
        const { w, premi } = await conAzioni(scarica)
        await premi('save')
        expect(servizi.salva).toHaveBeenCalledWith(COPIA)
        expect(w.get('[data-testid="talos-pc-file-note"]').text()).toBe('Saved as “ordini (1).csv”.')
        await premi('share')
        expect(servizi.condividi).toHaveBeenCalledWith(COPIA)
        expect(scarica).toHaveBeenCalledTimes(1)
        w.unmount()
    })

    it('SALVA-F4 si vede l\'avanzamento e la pausa; «Annulla» ferma lo scarico, non apre niente e non è un errore', async () => {
        let stato: (s: StatoFileRemoto) => void = () => {}
        let segnale: AbortSignal | null = null
        const { w, premi, ha } = await conAzioni((o) => {
            stato = o.onStato; segnale = o.segnale
            return new Promise((_, no) => { o.segnale.addEventListener('abort', () => no(errore('CANCELLED'))) })
        })
        await premi('save')
        expect(ha('save')).toBe(false)
        stato({ stato: 'in-scarico', fatti: 31, totale: 100 })
        await flushPromises()
        expect(w.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('31')
        // il foglio si ridisegna dopo l'apertura: lo scarico non si perde
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
        await flushPromises()
        expect([segnale!.aborted, w.get('[role="progressbar"]').attributes('aria-valuenow')]).toEqual([false, '31'])
        stato({ stato: 'pausa', fatti: 31, totale: 100 })
        await flushPromises()
        expect(w.text()).toContain('The connection with the computer dropped. The download resumes by itself.')
        await premi('cancel')
        expect(segnale!.aborted).toBe(true)
        expect(servizi.salva).not.toHaveBeenCalled()
        expect(ha('save')).toBe(true)
        expect(w.find('[role="alert"]').exists()).toBe(false)
        expect(w.get('[data-testid="talos-pc-file-note"]').text()).toBe('Download stopped.')
        w.unmount()
    })

    it('SALVA-F5 chiudere il foglio ferma lo scarico, e un file arrivato dopo non apre nessuna finestra', async () => {
        let segnale: AbortSignal | null = null
        let arriva: (c: typeof COPIA) => void = () => {}
        const { w, premi } = await conAzioni((o) => { segnale = o.segnale; return new Promise((ok) => { arriva = ok }) })
        await premi('save')
        w.unmount()
        expect(segnale!.aborted).toBe(true)
        arriva(COPIA)
        await flushPromises(); await vi.dynamicImportSettled(); await flushPromises()
        expect(servizi.salva).not.toHaveBeenCalled()
    })

    it('SALVA-F6 «Annulla» nelle finestre di Android non è un errore', async () => {
        servizi.salva.mockResolvedValue({ status: 'cancelled', delivery: 'android-saf' })
        servizi.condividi.mockResolvedValue('cancelled')
        const { w, premi } = await conAzioni(async () => COPIA)
        await premi('save')
        expect(w.get('[data-testid="talos-pc-file-note"]').text()).toBe('Nothing was saved.')
        await premi('share')
        expect(w.find('[data-testid="talos-pc-file-note"]').exists()).toBe(false)
        expect(w.find('[role="alert"]').exists()).toBe(false)
        w.unmount()
    })

    it('SALVA-F7 ogni guasto ha la sua frase, mai un codice, e si può riprovare', async () => {
        const frasi = new Set<string>()
        const codici = ['FILE_CHANGED', 'FILE_ABSENT', 'FOLDER_BLOCKED', 'NO_SPACE', 'CONNECT_FAILED', 'REVOKED', 'FILE_TOO_LARGE', 'CHECKSUM_MISMATCH', 'QUALCOSA_DI_NUOVO']
        for (const code of codici) {
            const { w, premi, ha } = await conAzioni(async () => { throw errore(code) })
            await premi('share')
            const frase = w.get('[role="alert"]').text()
            expect(frase).not.toMatch(/[A-Z]{3,}_|(?:chat|computer)\.[a-z]/u)
            frasi.add(frase)
            expect(ha('share')).toBe(true)
            w.unmount()
        }
        expect(frasi.size).toBe(codici.length)
        servizi.salva.mockRejectedValue(errore('TALOS_FILE_EXPORT_SAVE_FAILED'))
        const { w, premi } = await conAzioni(async () => COPIA)
        await premi('save')
        expect(w.get('[role="alert"]').text()).toContain('chosen place')
        w.unmount()
    })

    it('SALVA-F8 un pacchetto si salva soltanto; un eseguibile scoperto dopo lo scarico non si condivide', async () => {
        const apk = await conAzioni(async () => COPIA, nonMostrabile, 'talos.apk')
        expect([apk.ha('save'), apk.ha('share')]).toEqual([true, false])
        apk.w.unmount()
        const { w, premi, ha } = await conAzioni(async () => ({ ...COPIA, eseguibile: true }))
        await premi('share')
        expect(servizi.condividi).not.toHaveBeenCalled()
        expect([ha('save'), ha('share')]).toEqual([true, false])
        expect(w.text()).toContain('Apps and programs can only be saved, not shared.')
        w.unmount()
    })

    it('SALVA-F9 se Android ha tolto la copia dalla cache, il file si scarica di nuovo una volta sola', async () => {
        const scarica = vi.fn<Scarica>(async () => COPIA)
        servizi.condividi.mockRejectedValueOnce(errore('FILE_GONE'))
        const { w, premi } = await conAzioni(scarica)
        await premi('save'); await premi('share')
        expect(scarica).toHaveBeenCalledTimes(2)
        expect(servizi.condividi).toHaveBeenCalledTimes(2)
        expect(w.find('[role="alert"]').exists()).toBe(false)
        servizi.condividi.mockRejectedValue(errore('FILE_GONE'))
        await premi('share')
        expect(scarica).toHaveBeenCalledTimes(3)
        expect(w.find('[role="alert"]').exists()).toBe(true)
        w.unmount()
    })
})
