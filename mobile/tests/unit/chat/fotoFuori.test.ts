/** A chi una foto è già andata, e che cosa va al suo posto quando non può uscire. */
import { describe, expect, it, vi } from 'vitest'
import type { TalosMobileInputPart } from '@/lib/chat/attachmentContracts'
import {
    conIlSi, creaCancelloDegliStrumenti, destinatarioDi, mascheraFoto, siDellaFoto, TALOS_FOTO_FERMA, turniCheEscono,
    type CancelloDegliStrumenti,
} from '@/lib/chat/fotoFuori'

const riga = (id: string, role: string, model_profile_id: string | null) => ({ id, role, model_profile_id })
const immagine = (attachmentId: string): TalosMobileInputPart =>
    ({ type: 'image', attachmentId, name: 'foto.png', mediaType: 'image/png', base64: 'QUJD', sha256: 'a'.repeat(64) })

describe('destinatarioDi', () => {
    it.each([
        ['openai', null, 'openai'],
        ['ollama', 'http://192.168.1.20:11434/api', 'ollama@http://192.168.1.20:11434'],
        ['ollama', 'http://192.168.1.20:8080', 'ollama@http://192.168.1.20:8080'],
        ['openai', 'non è un indirizzo', null],
        ['openai', 'file:///foto', null],
        [null, 'https://uno.example', null],
    ] as const)('%s con indirizzo %s', (fornitore, indirizzo, atteso) => {
        expect(destinatarioDi(fornitore, indirizzo)).toBe(atteso)
    })
})

describe('siDellaFoto', () => {
    const CASA = 'ollama@http://192.168.1.20:11434'
    const storia = [
        riga('u1', 'user', 'local:gemma'), riga('a1', 'assistant', 'openai:gpt'),
        riga('u2', 'user', 'anthropic:claude'), riga('a2', 'assistant', 'anthropic:claude'),
    ]

    it('vale il fornitore del messaggio e quello delle sue risposte, anche nelle chat vecchie', () => {
        expect(siDellaFoto('u1', 'local', storia)).toBe(true)
        expect(siDellaFoto('u1', 'openai', storia)).toBe(true)
    })

    it('il fornitore di un messaggio dopo non ha avuto questa foto', () => {
        expect(siDellaFoto('u1', 'anthropic', storia)).toBe(false)
        expect(siDellaFoto('u2', 'openai', storia)).toBe(false)
    })

    it('chi non si sa, o un messaggio che non c’è, vale no', () => {
        expect(siDellaFoto('u1', null, storia)).toBe(false)
        expect(siDellaFoto('u1', null, [riga('u1', 'user', null)])).toBe(false)
        expect(siDellaFoto('assente', 'openai', storia)).toBe(false)
    })

    it('il segno vale per quel messaggio e quel fornitore, e si aggiunge agli altri', () => {
        const metadata = conIlSi(conIlSi({ altro: 1 }, 'u1', 'mistral'), 'u1', 'groq')
        expect(metadata).toEqual({ altro: 1, foto_si: { u1: ['mistral', 'groq'] } })
        expect(siDellaFoto('u1', 'mistral', storia, metadata)).toBe(true)
        expect(siDellaFoto('u1', 'groq', storia, metadata)).toBe(true)
        expect(siDellaFoto('u2', 'mistral', storia, metadata)).toBe(false)
        expect(conIlSi({ altro: 1 }, 'u1', null)).toEqual({ altro: 1 })
    })

    it('un segno rovinato sul disco non dà permessi e non rompe', () => {
        for (const foto_si of ['openai', ['openai'], { u2: 'openai' }, { u2: [null, 1] }, null]) {
            expect(siDellaFoto('u2', 'openai', storia, { foto_si })).toBe(false)
        }
    })

    it('a un indirizzo scritto dalla persona vale solo il segno con lo stesso indirizzo', () => {
        const mie = [riga('u1', 'user', 'ollama:llava'), riga('a1', 'assistant', 'ollama:llava')]
        expect(siDellaFoto('u1', CASA, mie)).toBe(false)
        const metadata = conIlSi({}, 'u1', CASA)
        expect(siDellaFoto('u1', CASA, mie, metadata)).toBe(true)
        expect(siDellaFoto('u1', 'ollama@http://192.168.1.99:11434', mie, metadata)).toBe(false)
        // Tolto l'indirizzo, le righe dicono «ollama» ma la foto era andata altrove.
        expect(siDellaFoto('u1', 'ollama', mie, metadata)).toBe(false)
    })
})

describe('creaCancelloDegliStrumenti', () => {
    const cancello = (cambi: Partial<CancelloDegliStrumenti> = {}) => {
        const dati = {
            vietate: vi.fn(async () => false), sempre: () => false, destinatario: () => 'openai' as string | null,
            giaAvuta: vi.fn(async () => false), chiedi: vi.fn(async (): Promise<boolean | null> => true), segna: vi.fn(), ...cambi,
        }
        return { dati, restano: creaCancelloDegliStrumenti(dati) }
    }

    it('due strumenti insieme sulla stessa foto: una domanda, e il sì vale per tutti e due', async () => {
        const { dati, restano } = cancello()
        expect(await Promise.all([restano('modello', ['uno']), restano('modello', ['uno'])])).toEqual([false, false])
        expect(dati.chiedi).toHaveBeenCalledTimes(1)
        expect(dati.segna).toHaveBeenCalledTimes(1)
        expect(dati.segna).toHaveBeenCalledWith('uno', 'openai')
    })

    it('il sì a un destinatario non vale per l’altro', async () => {
        const { dati, restano } = cancello({ destinatario: (chi) => chi === 'modello' ? 'anthropic' : 'openai' })
        await restano('modello', ['uno'])
        await restano('disegno', ['uno'])
        expect(dati.chiedi).toHaveBeenCalledTimes(2)
    })

    it('si chiede solo per le foto senza un sì', async () => {
        const { dati, restano } = cancello({ giaAvuta: vi.fn(async (file: string) => file === 'uno') })
        expect(await restano('disegno', ['uno', 'due', 'due'])).toBe(false)
        expect(dati.chiedi).toHaveBeenCalledWith(1, 'disegno')
        expect(dati.segna).toHaveBeenCalledTimes(1)
    })

    it('un no vale per tutto il giro; una domanda che non si apre ferma senza essere un no', async () => {
        const no = cancello({ chiedi: vi.fn(async () => false) })
        expect(await no.restano('modello', ['uno'])).toBe(true)
        expect(await no.restano('modello', ['uno'])).toBe(true)
        expect(no.dati.chiedi).toHaveBeenCalledTimes(1)
        expect(no.dati.segna).not.toHaveBeenCalled()

        const chiusa = cancello({ chiedi: vi.fn(async (): Promise<boolean | null> => true).mockResolvedValueOnce(null) })
        expect(await chiusa.restano('modello', ['uno'])).toBe(true)
        expect(await chiusa.restano('modello', ['uno'])).toBe(false)
    })

    it('un «mai» arrivato mentre la domanda era aperta supera il sì', async () => {
        const { dati, restano } = cancello({ vietate: vi.fn(async () => true).mockResolvedValueOnce(false) })
        expect(await restano('modello', ['uno'])).toBe(true)
        expect(dati.chiedi).toHaveBeenCalledTimes(1)
        expect(dati.segna).not.toHaveBeenCalled()
    })

    it('senza domanda: il modello locale può guardare, «sempre» manda, chi non si sa non riceve', async () => {
        for (const [cambi, resta] of [
            [{ destinatario: () => 'local', vietate: async () => true }, false], [{ sempre: () => true }, false],
            [{ destinatario: () => null }, true], [{ vietate: async () => true }, true],
        ] as [Partial<CancelloDegliStrumenti>, boolean][]) {
            const { dati, restano } = cancello(cambi)
            expect(await restano('modello', ['uno'])).toBe(resta)
            expect(dati.chiedi).not.toHaveBeenCalled()
        }
        expect(await cancello().restano('disegno')).toBe(false)
    })

    it('un errore di lettura ferma quella foto e non blocca le domande dopo', async () => {
        const { restano } = cancello({ giaAvuta: vi.fn(async () => false).mockRejectedValueOnce(new Error('disco')) })
        await expect(restano('modello', ['uno'])).rejects.toThrow('disco')
        expect(await restano('modello', ['due'])).toBe(false)
    })
})

describe('la foto che non esce', () => {
    it('diventa una riga di testo; quella di una pagina web resta', () => {
        const [mia, web] = mascheraFoto([immagine('foto'), immagine('web-image:1')])
        expect(mia).toEqual(expect.objectContaining({ type: 'document_text', attachmentId: 'foto', text: TALOS_FOTO_FERMA }))
        expect(mia).not.toHaveProperty('base64')
        expect(web).toEqual(immagine('web-image:1'))
    })

    it('senza foto non si rilegge niente; con una foto sì, e i turni di partenza restano interi', async () => {
        const vietate = vi.fn(async () => true)
        const senza = [{ role: 'user', content: 'ciao' }, { role: 'user', content: 'pagina', parts: [immagine('web-image:1')] }]
        expect(await turniCheEscono(senza, vietate)).toBe(senza)
        expect(vietate).not.toHaveBeenCalled()

        const con = [{ role: 'user', content: 'guarda', parts: [immagine('foto')] }]
        expect((await turniCheEscono(con, vietate))[0]!.parts![0]!.type).toBe('document_text')
        expect(con[0]!.parts[0]!.type).toBe('image')
        expect(await turniCheEscono(con, async () => false)).toBe(con)
    })
})
