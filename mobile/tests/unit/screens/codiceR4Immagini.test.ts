// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import type { TalosPickedFile } from '@/services/nativeFilePicker'
import testiAllegati from '@/lib/harness/r4/testi/app-allegati-r4.json'

/**
 * ⛔ K3-C Allegati A2 (ledger `LEDGER-K3-ALLEGATI-2026-10-16.md`; owner 16/10 «Immagini», «Anteprima vera», consenso «Stessa regola
 * della chat»). La galleria e la fotocamera della chat nel Codice su r4: il controllo del desktop (`allegaFile`), il consenso della
 * chat col fornitore del modello del Codice, il caricamento in r4 (`POST /api/v1/chat-images`), il vassoio della chat e l'invio con
 * `immagini` e la bolla. Le risposte di r4 sono quelle VERE registrate sul Pad (`immagini-risposte-2161afb32.json`).
 */
const vere = JSON.parse(readFileSync(resolve(__dirname, '..', '..', 'fixtures', 'r4', 'immagini-risposte-2161afb32.json'), 'utf8'))
const ID1: string = vere.immagine1.d.data.id
const SESSIONE = '33333333-3333-4333-8333-333333333333'
const en = testiAllegati.en as Record<string, string>

const stato = vi.hoisted(() => ({
    richieste: [] as { metodo: string; percorso: string; corpo?: string }[],
    rispondi: null as null | ((r: { metodo: string; percorso: string; corpo?: string }) => { stato: number; corpo: string } | null),
    lette: [] as string[],
    scelte: [] as TalosPickedFile[],
    scatti: 0,
    shell: { image_attachment_consent: 'allow' as 'allow' | 'ask' | 'deny' },
    setShell: [] as Record<string, unknown>[],
    ascolta: null as null | ((pezzo: unknown) => void),
    apertura: null as string | null,
    spinte: [] as unknown[],
}))
vi.mock('vue-router', async () => {
    const { reactive } = await import('vue')
    const rotta = reactive({ params: { id: '33333333-3333-4333-8333-333333333333' } })
    return { useRoute: () => rotta, useRouter: () => ({ push: (dove: unknown) => { stato.spinte.push(dove) }, replace: vi.fn() }) }
})
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => ({ disponibile: true, acceso: true, porta: 4178, cartella: '/data/w' }) }))
vi.mock('@/services/secureKeyStore', () => ({ getProviderKey: async () => null }))
vi.mock('@/services/nativeCamera', () => ({
    createTalosNativeCamera: () => ({
        pickPhotos: async () => stato.scelte,
        takePhoto: async () => { stato.scatti += 1; return stato.scelte.slice(0, 1) },
    }),
}))
vi.mock('@/stores/chatController', async () => {
    const { ref, reactive } = await import('vue')
    const chat = {
        profiles: ref<TalosMobileModelProfileView[]>([]), discoveryProblems: ref([]), refreshingModels: ref(false),
        endpoints: reactive<Record<string, string | null>>({}), selectedModelId: ref<string | null>(null), effort: ref('medium'),
    }
    return { useChatController: () => chat }
})
vi.mock('@/lib/harness/r4/clienteR4', () => ({
    talosClienteR4: (): TalosR4ClientePonte => ({
        richiesta: async (r) => {
            stato.richieste.push(r)
            const scelta = stato.rispondi?.(r)
            if (scelta) return scelta
            const ok = (d: unknown) => ({ stato: 200, corpo: JSON.stringify(d) })
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') return ok({ ok: true, data: { items: [{ sessionId: SESSIONE, nome: 'Prova', permessi: 'Full access', permessiPerAttrezzo: {}, modello: 'deepseek:deepseek-v4-pro', reasoning: null }] } })
            if (r.percorso === '/api/v1/chat-images') return { stato: vere.immagine1.stato, corpo: JSON.stringify(vere.immagine1.d) }
            if (r.percorso.endsWith('/resume') || r.percorso.endsWith('/queue')) return ok(vere.soloImmagine.d)
            return ok({ ok: true, data: {} })
        },
        immagine: async ({ id }) => { stato.lette.push(id); return { stato: 200, tipo: 'image/png', base64: 'AQID' } },
        apriFlusso: async ({ id }) => { stato.apertura = id },
        chiudiFlusso: async () => undefined,
        apriTerminale: async () => undefined,
        scriviTerminale: async () => undefined,
        ridimensionaTerminale: async () => undefined,
        chiudiTerminale: async () => undefined,
        addListener: (async (evento: string, a: (p: unknown) => void) => {
            if (evento === 'r4Pezzo') stato.ascolta = a
            return { remove: async () => undefined }
        }) as unknown as TalosR4ClientePonte['addListener'],
    }),
}))
/** Che cosa succede quando il Codice rilegge le scelte dal disco. */
const rilettura = vi.hoisted(() => ({ fai: async () => undefined as void }))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: {
            chat_layout: { message_style: 'sections', bubble_scale: 'large' },
            get shell() { return { debug_diagnostics: false, streaming_animation: 'fade', composer_shape: 'calm', composer_plus: 'dropdown', codice_model: null, codice_effort: null, ...stato.shell } },
            voice: { dictation_language: 'auto' },
        },
        setShell: async (patch: Record<string, unknown>) => { stato.setShell.push(patch) },
        rileggi: async () => { await rilettura.fai() },
    }),
}))
vi.mock('@/composables/useTalosMobileDictation', async () => {
    const { ref } = await import('vue')
    return { useTalosMobileDictation: () => ({ visible: ref(true), status: ref('idle'), level: ref(0), error: ref(''), errorCode: ref(null), toggle: vi.fn(), cancel: vi.fn(), finisci: vi.fn(), dimenticaErrore: vi.fn() }) }
})

import CodiceR4Screen from '@/screens/CodiceR4Screen.vue'
import TalosMobileComposer from '@/components/chat/TalosMobileComposer.vue'
import TalosMobileImageConsent from '@/components/chat/TalosMobileImageConsent.vue'
import { TALOS_BYTE_IMMAGINE } from '@/lib/chat/byteImmagine'
import { useAllegatiR4 } from '@/composables/useAllegatiR4'
import TalosCodiceR4Header from '@/components/codice/TalosCodiceR4Header.vue'
import { TALOS_APPROVAZIONI_R4, type PonteApprovazioniR4 } from '@/lib/harness/r4/approvazioniPonte'
import { useChatController } from '@/stores/chatController'
const chat = useChatController() as unknown as { endpoints: Record<string, string | null> }

const foto = (nome: string, tipo = 'image/png', byte?: number): TalosPickedFile => {
    const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: tipo })
    return { name: nome, declaredMediaType: tipo, sizeBytes: byte ?? blob.size, source: { kind: 'web-blob', blob } }
}
async function asciuga() { for (let i = 0; i < 8; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
async function schermata() {
    const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
    await asciuga()
    return w
}
const compositore = (w: ReturnType<typeof mount>) => w.getComponent(TalosMobileComposer)
const caricamenti = () => stato.richieste.filter((r) => r.percorso === '/api/v1/chat-images')
const invii = () => stato.richieste.filter((r) => r.metodo === 'POST' && /\/(resume|queue)$/u.test(r.percorso)).map((r) => JSON.parse(r.corpo ?? '{}'))
const vassoio = (w: ReturnType<typeof mount>) => compositore(w).props('attachments') as { displayName: string; status: string; vaultFileId: string | null; error: string | null }[]

afterEach(() => {
    document.body.innerHTML = ''
    stato.richieste = []
    stato.rispondi = null
    stato.lette = []
    stato.scelte = []
    stato.scatti = 0
    stato.shell.image_attachment_consent = 'allow'
    stato.setShell = []
    stato.spinte = []
    vi.useRealTimers()
    for (const id of Object.keys(chat.endpoints)) delete chat.endpoints[id]
    rilettura.fai = async () => undefined
})

describe('le immagini nel Codice su r4 (K3-C Allegati A2)', () => {
    it('CIM-01 galleria e fotocamera: l\'immagine si carica in r4 come dataURL e il vassoio della chat la mostra pronta con l\'id di r4', async () => {
        stato.scelte = [foto('Foto 16-10 alle 21.00.png')]
        const w = await schermata()
        expect(compositore(w).props('attachmentsAvailable')).toBe(true)
        // A3: «Dalla Libreria» resta spenta nel Codice, e il perché si dice in parole semplici
        expect(compositore(w).props('contextDisabledReason')).toBe('The Library is not connected to Code yet: attach a file from the device or from the ▤ panel.')
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        expect(caricamenti().map((r) => JSON.parse(r.corpo!))).toEqual([{ nome: 'Foto 16-10 alle 21.00.png', dataUrl: 'data:image/png;base64,iVBORw==' }])
        expect(vassoio(w)).toMatchObject([{ displayName: 'Foto 16-10 alle 21.00.png', status: 'authorized', vaultFileId: `r4:${ID1}`, error: null }])
        compositore(w).vm.$emit('takePhoto')
        await asciuga()
        expect(stato.scatti).toBe(1)
        expect(vassoio(w)).toHaveLength(2)
        compositore(w).vm.$emit('removeAttachment', (vassoio(w)[0] as unknown as { id: string }).id)
        await asciuga()
        expect(vassoio(w)).toHaveLength(1)
        w.unmount()
    })

    it('CIM-02 il consenso della chat: «chiedi» fa la domanda col nome del fornitore del Codice; «No» non carica; «Sempre» si ricorda; «mai» lo dice', async () => {
        stato.shell.image_attachment_consent = 'ask'
        stato.scelte = [foto('a.png'), foto('b.png')]
        const w = await schermata()
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        // a chi vanno, quante sono, e che escono da qui: i tre fatti che servono per decidere
        const domanda = document.querySelector('[role="dialog"]')?.textContent
        expect(domanda).toContain('Send 2 images to DeepSeek?')
        expect(domanda).toContain('Sent outside this device, with your message')
        // «No» e la ✕ valgono lo stesso: niente parte e niente si ricorda
        for (const rifiuto of ['no', 'close']) {
            ;(document.querySelector(`[data-testid="talos-image-consent-${rifiuto}"]`) as HTMLElement).click()
            await asciuga()
            expect(document.querySelector('[data-testid="talos-image-consent"]')).toBeNull()
            expect(caricamenti()).toEqual([])
            expect(vassoio(w)).toEqual([])
            expect(stato.setShell).toEqual([])
            compositore(w).vm.$emit('pickPhotos')
            await asciuga()
        }
        // «Sempre» chiede conferma, e solo la conferma salva e carica
        ;(document.querySelector('[data-testid="talos-image-consent-always"]') as HTMLElement).click()
        await asciuga()
        expect(stato.setShell).toEqual([])
        expect(caricamenti()).toEqual([])
        ;(document.querySelector('[data-testid="talos-image-consent-confirm-always"]') as HTMLElement).click()
        await asciuga()
        expect(stato.setShell).toEqual([{ image_attachment_consent: 'allow' }])
        expect(caricamenti()).toHaveLength(2)
        expect(document.querySelector('[data-testid="talos-image-consent"]')).toBeNull()
        w.unmount()

        stato.shell.image_attachment_consent = 'deny'
        stato.richieste = []
        const w2 = await schermata()
        compositore(w2).vm.$emit('pickPhotos')
        await asciuga()
        expect(document.querySelector('[data-testid="talos-image-consent"]')).toBeNull()
        expect(caricamenti()).toEqual([])
        expect(compositore(w2).props('attachmentError')).toBe('Images cannot leave this device. Change the choice in Settings → Privacy.')
        w2.unmount()
    })

    it.each([
        ['«mai» scelto nell’altra pagina', async () => { stato.shell.image_attachment_consent = 'deny' }, 'Images cannot leave this device. Change the choice in Settings → Privacy.'],
        ['disco che non si legge', async () => { throw new Error('LETTURA_ROTTA') }, 'Image not sent: your choice could not be read. Try again, or choose again in Settings → Privacy.'],
    ] as const)('CIM-02b %s: il Codice rilegge la scelta e l’immagine non si carica', async (_nome, fai, avviso) => {
        stato.scelte = [foto('a.png')]
        const w = await schermata()
        rilettura.fai = fai
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        expect(caricamenti()).toEqual([])
        expect(document.querySelector('[data-testid="talos-image-consent"]')).toBeNull()
        expect(compositore(w).props('attachmentError')).toBe(avviso)
        w.unmount()
    })

    it('CIM-03 l\'invio porta le immagini a r4: col testo, il testo; da sole, la frase per il modello del desktop; il vassoio si svuota', async () => {
        stato.scelte = [foto('a.png')]
        const w = await schermata()
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        await w.get('[data-testid="talos-composer-prompt"]').setValue('Cosa vedi?')
        compositore(w).vm.$emit('send')
        await asciuga()
        expect(invii()).toEqual([{ messaggio: 'Cosa vedi?', immagini: [{ id: ID1 }] }])
        expect(vassoio(w)).toEqual([])
        // a giro vivo l'immagine va nella coda di r4 col testo
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        compositore(w).vm.$emit('queue', 'E questa?')
        await asciuga()
        expect(invii()[1]).toEqual({ messaggio: 'E questa?', immagini: [{ id: ID1 }] })
        expect(vassoio(w)).toEqual([])
        w.unmount()

        stato.richieste = []
        const w2 = await schermata()
        compositore(w2).vm.$emit('pickPhotos')
        await asciuga()
        compositore(w2).vm.$emit('send')
        await asciuga()
        expect(invii()).toEqual([{ messaggio: 'Describe the attached image.', immagini: [{ id: ID1 }] }])
        w2.unmount()
    })

    it('CIM-04 il controllo del desktop: formato e peso si dicono con le sue parole e non caricano; un rifiuto di r4 lascia la bozza fallita', async () => {
        stato.scelte = [foto('x.gif', 'image/gif')]
        const w = await schermata()
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        expect(compositore(w).props('attachmentError')).toBe(`${en['attachments.imageFormat']} · ${en['attachments.imageFormatBody']}`)
        stato.scelte = [foto('grande.jpg', 'image/jpeg', 5 * 1024 * 1024 + 1)]
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        expect(compositore(w).props('attachmentError')).toBe(`${en['attachments.imageTooLarge']} · ${en['attachments.imageTooLargeBody']}`)
        expect(caricamenti()).toEqual([])
        stato.scelte = [foto('a.png')]
        stato.rispondi = (r) => (r.percorso === '/api/v1/chat-images' ? { stato: vere.formatoSbagliato.stato, corpo: JSON.stringify(vere.formatoSbagliato.d) } : null)
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        // ⛔ D-F3-1 (Desktop 25/10): mai il codice né la frase inglese di r4 nel vassoio; `QUERY_INVALID` su un'immagine è il formato
        expect(vassoio(w)).toMatchObject([{ status: 'failed', error: `${en['attachments.imageFailed']} · ${en['attachments.imageFormatBody']}` }])
        compositore(w).vm.$emit('send')
        await asciuga()
        expect(invii()).toEqual([])
        // uno stato d'errore non si crede nemmeno se il corpo porta un id
        compositore(w).vm.$emit('removeAttachment', (vassoio(w)[0] as unknown as { id: string }).id)
        stato.rispondi = (r) => (r.percorso === '/api/v1/chat-images' ? { stato: 500, corpo: JSON.stringify(vere.immagine1.d) } : null)
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        expect(vassoio(w)).toMatchObject([{ status: 'failed', error: `${en['attachments.imageFailed']} · TALOS could not add this file.` }])
        w.unmount()
    })

    it('CIM-05 l\'anteprima vera: la schermata dà alle bolle il lettore di r4; un\'immagine appena caricata non si rilegge, le altre una volta sola', async () => {
        stato.scelte = [foto('a.png')]
        const w = await schermata()
        const lettore = (w.vm.$ as unknown as { provides: Record<symbol, unknown> }).provides[TALOS_BYTE_IMMAGINE as symbol] as (id: string) => Promise<Uint8Array | null>
        expect(typeof lettore).toBe('function')
        compositore(w).vm.$emit('pickPhotos')
        await asciuga()
        expect(Array.from((await lettore(`r4:${ID1}`))!)).toEqual([137, 80, 78, 71])
        expect(stato.lette).toEqual([])
        const altro = 'b'.repeat(64)
        expect(Array.from((await lettore(`r4:${altro}`))!)).toEqual([1, 2, 3])
        await lettore(`r4:${altro}`)
        expect(stato.lette).toEqual([altro])
        expect(await lettore('vault-file-1')).toBeNull()
        w.unmount()
    })

    it('CIM-06 una scelta a metà e la sessione che cambia: il vassoio resta vuoto e niente si carica', async () => {
        let scelte!: () => void
        const lavoro = useAllegatiR4({
            cliente: () => ({ richiesta: async (r: { percorso: string }) => { stato.richieste.push(r as never); return { stato: vere.immagine1.stato, corpo: JSON.stringify(vere.immagine1.d) } } }) as unknown as TalosR4ClientePonte,
            fotocamera: () => ({ pickPhotos: () => new Promise<TalosPickedFile[]>((ok) => { scelte = () => ok([foto('a.png')]) }), takePhoto: async () => [] }),
            selettoreFile: () => ({ pickFiles: async () => [] }),
            consenso: () => 'allow', ricordaSempre: () => undefined, fornitore: () => ({ id: 'deepseek', nome: 'DeepSeek' }), lingua: () => 'en', t: (k) => k,
        })
        const scelta = lavoro.scegli('galleria')
        await flushPromises()
        lavoro.svuota()
        scelte()
        await scelta
        await asciuga()
        expect(lavoro.vassoio).toEqual([])
        expect(caricamenti()).toEqual([])
    })
})

/** Il nucleo rilegge la conversazione CON le sue immagini: ogni giro che parte di qui le fa uscire di nuovo. */
describe('le foto già nella conversazione passano dalla stessa scelta', () => {
    async function evento(e: unknown, n: number) {
        stato.ascolta?.({ id: String(stato.apertura), testo: `id: ${n}\ndata: ${JSON.stringify(e)}\n\n` })
        await asciuga()
    }
    const FINE = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: {} }
    const GIRO = { type: 'RunStarted', runId: 'g1', input: { consegna: 'Cosa vedi?', immagini: [{ id: ID1, nome: 'a.png', mimeType: 'image/png', byte: 4 }] } }
    async function conUnaFotoNellaStoria() {
        const w = await schermata()
        await evento(FINE, 0)
        await evento(GIRO, 1)
        await evento({ type: 'RunFinished', runId: 'g1' }, 2)
        expect(w.text()).toContain('Cosa vedi?')
        return w
    }
    async function scrive(w: ReturnType<typeof mount>, testo: string) {
        await w.get('[data-testid="talos-composer-prompt"]').setValue(testo)
        await asciuga()
        compositore(w).vm.$emit('send')
        await asciuga()
    }
    const domande = (w: ReturnType<typeof mount>) => w.findAllComponents(TalosMobileImageConsent)

    it('CIM-07 «mai»: un messaggio di solo testo non parte, e lo schermo dice perché', async () => {
        const w = await conUnaFotoNellaStoria()
        stato.shell.image_attachment_consent = 'deny'
        await scrive(w, 'E poi?')
        expect(invii()).toEqual([])
        expect(w.text()).toContain('this conversation contains images')
        expect((w.get('[data-testid="talos-composer-prompt"]').element as HTMLTextAreaElement).value).toBe('E poi?')
        w.unmount()
    })

    it('CIM-08 «chiedi»: la domanda una volta sola; «No» non manda, «Solo questa volta» vale per i giri dopo', async () => {
        const w = await conUnaFotoNellaStoria()
        stato.shell.image_attachment_consent = 'ask'
        await scrive(w, 'E poi?')
        expect(invii()).toEqual([])
        expect(domande(w)).toHaveLength(1)
        domande(w)[0]!.vm.$emit('answer', 'deny')
        await asciuga()
        expect(invii()).toEqual([])
        compositore(w).vm.$emit('send')
        await asciuga()
        domande(w)[0]!.vm.$emit('answer', 'once')
        await asciuga()
        expect(invii()).toEqual([{ messaggio: 'E poi?' }])
        expect(domande(w)).toHaveLength(0)
        w.unmount()
    })

    it('CIM-09 «sempre»: parte come prima, senza domande', async () => {
        const w = await conUnaFotoNellaStoria()
        await scrive(w, 'E poi?')
        expect(invii()).toEqual([{ messaggio: 'E poi?' }])
        w.unmount()
    })

    const scritto = (w: ReturnType<typeof mount>) => (w.get('[data-testid="talos-composer-prompt"]').element as HTMLTextAreaElement).value
    async function risponde(w: ReturnType<typeof mount>, come: 'deny' | 'once') {
        domande(w)[0]!.vm.$emit('answer', come)
        await asciuga()
    }
    const dalDispositivo = () => stato.richieste.filter((r) => r.metodo === 'POST' && !r.percorso.endsWith('/chat-images')).map((r) => r.percorso.split(SESSIONE)[1])

    it.each(['deny', 'ask'] as const)('CIM-10 «%s»: un invio prima che la storia arrivi, a pezzi, aspetta e poi passa dalla scelta', async (scelta) => {
        const w = await schermata()
        stato.shell.image_attachment_consent = scelta
        await scrive(w, 'E poi?')
        expect(invii()).toEqual([])
        await evento(GIRO, 1)
        await evento({ type: 'RunFinished', runId: 'g1' }, 2)
        expect(invii()).toEqual([])
        expect(domande(w)).toHaveLength(0)
        await evento(FINE, 3)
        expect(invii()).toEqual([])
        expect(scritto(w)).toBe('E poi?')
        expect(domande(w)).toHaveLength(scelta === 'ask' ? 1 : 0)
        if (scelta === 'ask') {
            await risponde(w, 'once')
            expect(invii()).toEqual([{ messaggio: 'E poi?' }])
        }
        w.unmount()
    })

    it('CIM-11 la storia non arriva: dopo il tempo massimo non parte, lo dice e il testo resta; con «sempre» non si aspetta', async () => {
        const w = await schermata()
        stato.shell.image_attachment_consent = 'deny'
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        await scrive(w, 'E poi?')
        vi.advanceTimersByTime(15_000)
        await asciuga()
        expect(invii()).toEqual([])
        expect(w.text()).toContain('this conversation is still loading')
        expect(scritto(w)).toBe('E poi?')
        vi.useRealTimers()
        stato.shell.image_attachment_consent = 'allow'
        compositore(w).vm.$emit('send')
        await asciuga()
        expect(invii()).toEqual([{ messaggio: 'E poi?' }])
        w.unmount()
    })

    it('CIM-12 «mai»: un modello che non vede immagini non si ferma; se non si sa, si ferma e le Impostazioni sono lì', async () => {
        const w = await conUnaFotoNellaStoria()
        stato.shell.image_attachment_consent = 'deny'
        await scrive(w, 'E poi?')
        expect(invii()).toEqual([])
        await w.get('[data-testid="talos-codice-r4-apri-privacy"]').trigger('click')
        expect(stato.spinte).toEqual([{ name: 'settings', query: { tab: 'privacy' } }])
        stato.rispondi = (r) => (r.percorso === '/api/v1/models' ? { stato: 200, corpo: JSON.stringify({ ok: true, data: { modelli: [{ id: 'deepseek:deepseek-v4-pro', inputModalities: ['text'] }] } }) }
            : r.percorso === '/api/v1/context-settings' ? { stato: 200, corpo: JSON.stringify({ ok: true, data: { modelloDelRiassunto: null, riservaDelRiassunto: null } }) } : null)
        compositore(w).vm.$emit('send')
        await asciuga()
        expect(invii()).toEqual([{ messaggio: 'E poi?' }])
        w.unmount()
    })

    it('CIM-13 «Per questa sessione» su una carta: se la scelta ferma, nessun permesso si allarga e la domanda è una', async () => {
        const w = await conUnaFotoNellaStoria()
        const carta = (w.vm.$ as unknown as { provides: Record<symbol, PonteApprovazioniR4> }).provides[TALOS_APPROVAZIONI_R4 as symbol]!
        stato.shell.image_attachment_consent = 'ask'
        const no = carta.rispondi('a1', 'sessione', 'scrivi')
        await asciuga()
        await risponde(w, 'deny')
        expect(domande(w)).toHaveLength(0)
        expect((await no).ok).toBe(false)
        expect(dalDispositivo()).toEqual([])
        expect(w.text()).toContain('this conversation contains images')
        const si = carta.rispondi('a1', 'sessione', 'scrivi')
        await asciuga()
        await risponde(w, 'once')
        expect((await si).ok).toBe(true)
        expect(dalDispositivo()).toEqual(['/settings', '/approve'])
        w.unmount()
    })

    it('CIM-14 «mai»: approva, domanda, piano, compatta e coda non partono, e lo schermo dice perché', async () => {
        const w = await conUnaFotoNellaStoria()
        const carta = (w.vm.$ as unknown as { provides: Record<symbol, PonteApprovazioniR4> }).provides[TALOS_APPROVAZIONI_R4 as symbol]!
        const tutte = async () => {
            const esiti = [
                (await carta.rispondi('a1', 'unaVolta', 'scrivi')).ok,
                (await carta.rispondiDomanda({ requestId: 'd1', status: 'answered', answers: {} })).ok,
                (await carta.decidiPiano({ requestId: 'p1', decisione: 'procedi-con-conferma', hash: 'h' })).ok,
            ]
            w.getComponent(TalosCodiceR4Header).vm.$emit('compatta')
            await asciuga()
            compositore(w).vm.$emit('queue', 'Dopo')
            await asciuga()
            return esiti
        }
        stato.shell.image_attachment_consent = 'deny'
        expect(await tutte()).toEqual([false, false, false])
        expect(dalDispositivo()).toEqual([])
        expect(w.text()).toContain('this conversation contains images')
        // le stesse azioni, con «sempre», partono: il silenzio di sopra è la scelta e non la prova
        stato.shell.image_attachment_consent = 'allow'
        expect(await tutte()).toEqual([true, true, true])
        expect(dalDispositivo()).toEqual(['/approve', '/question', '/plan-decision', '/compact', '/queue'])
        w.unmount()
    })

    it('CIM-15 «chiedi»: chi esce e rientra non risponde due volte; un altro indirizzo dello stesso fornitore sì', async () => {
        stato.shell.image_attachment_consent = 'ask'
        const w = await conUnaFotoNellaStoria()
        await scrive(w, 'Uno')
        await risponde(w, 'once')
        w.unmount()
        const w2 = await conUnaFotoNellaStoria()
        await scrive(w2, 'Due')
        expect(domande(w2)).toHaveLength(0)
        expect(invii().map((i) => i.messaggio)).toEqual(['Uno', 'Due'])
        chat.endpoints.deepseek = 'https://altrove.example/v1'
        await scrive(w2, 'Tre')
        expect(domande(w2)).toHaveLength(1)
        expect(invii()).toHaveLength(2)
        w2.unmount()
    })

    it.each([
        ['il testo', async (w: ReturnType<typeof mount>) => { await w.get('[data-testid="talos-composer-prompt"]').setValue('E poi? Anzi') }, 'E poi? Anzi', 0],
        ['un allegato', async (w: ReturnType<typeof mount>) => { compositore(w).vm.$emit('pickPhotos') }, 'E poi?', 1],
    ] as const)('CIM-17 la bozza che cambia durante l’attesa (%s): non parte e resta intera', async (_nome, cambia, testo, allegati) => {
        for (const come of ['send', 'queue'] as const) {
            stato.richieste = []
            const w = await schermata()
            stato.scelte = [foto('b.png')]
            stato.shell.image_attachment_consent = 'ask'
            await w.get('[data-testid="talos-composer-prompt"]').setValue('E poi?')
            compositore(w).vm.$emit(come, 'E poi?')
            await asciuga()
            stato.shell.image_attachment_consent = 'allow'
            await cambia(w)
            await asciuga()
            await evento(FINE, 0)
            expect(invii()).toEqual([])
            expect(scritto(w)).toBe(testo)
            expect(vassoio(w)).toHaveLength(allegati)
            // un altro tocco manda quello che c'è adesso
            compositore(w).vm.$emit('send')
            await asciuga()
            expect(invii().map((i) => i.messaggio)).toEqual([testo])
            w.unmount()
        }
    })

    it('CIM-18 «mai», modello cieco e rete lenta: scelto intanto un modello che vede, le foto non escono', async () => {
        const w = await conUnaFotoNellaStoria()
        stato.shell.image_attachment_consent = 'deny'
        let arriva!: () => void
        const lenta = new Promise<void>((ok) => { arriva = ok })
        const dati = (d: unknown) => ({ stato: 200, corpo: JSON.stringify({ ok: true, data: d }) })
        stato.rispondi = ((r: { percorso: string }) => (r.percorso === '/api/v1/models'
            ? lenta.then(() => dati({ modelli: [{ id: 'deepseek:deepseek-v4-pro', inputModalities: ['text'] }, { id: 'openai:vede', inputModalities: ['text', 'image'] }] }))
            : r.percorso === '/api/v1/context-settings' ? dati({ modelloDelRiassunto: null, riservaDelRiassunto: null }) : null)) as never
        await scrive(w, 'E poi?')
        expect(invii()).toEqual([])
        await evento({ type: 'CUSTOM', name: 'talos.impostazioni-sessione', value: { istantanea: { versione: 9, modello: 'openai:vede' } } }, 3)
        arriva()
        await asciuga()
        expect(invii()).toEqual([])
        expect(scritto(w)).toBe('E poi?')
        expect(w.text()).toContain('your choice does not let them')
        w.unmount()
    })

    it('CIM-16 una scelta illeggibile non dà la colpa alla persona; un secondo tocco a domanda aperta non riceve un «no»', async () => {
        const w = await conUnaFotoNellaStoria()
        rilettura.fai = async () => { throw new Error('LETTURA_ROTTA') }
        await scrive(w, 'E poi?')
        expect(w.text()).toContain('your choice about sending them could not be read')
        expect(w.text()).not.toContain('your choice does not let them')
        rilettura.fai = async () => undefined
        stato.shell.image_attachment_consent = 'ask'
        for (let i = 0; i < 2; i++) { compositore(w).vm.$emit('send'); await asciuga() }
        expect(domande(w)).toHaveLength(1)
        expect(w.text()).not.toContain('your choice does not let them')
        await risponde(w, 'once')
        expect(invii()).toEqual([{ messaggio: 'E poi?' }])
        expect(domande(w)).toHaveLength(0)
        w.unmount()
    })
})
