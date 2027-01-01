import { describe, expect, it } from 'vitest'
import { anteprimaDalPc, PEZZO_REMOTO, scaricaAllegatoDalPc, type NativoFileRemoti, type StatoFileRemoto } from '@/lib/remoto/fileRemoti'
import { creaPonteRemotoR4 } from '@/lib/remoto/ponteRemotoR4'

/*
 * ⛔ Owner 26/10/2026: «dalla chat il file ordini dal pad si deve poter aprire se ci clicco sopra». In una sessione del PC il chip si
 * apre senza rotte nuove (revisione del Desktop 26/10): `file.list` dà gli allegati della conversazione (`origine: 'allegato'`, il nome
 * è l'ultimo segmento del percorso del chip, unico in `allegati/` perché il PC aggiunge -2, -3…), `file.read` li legge in sola lettura
 * a pezzi di al più 512 KiB (contratto Parte 2). Nessun percorso parte dal dispositivo.
 */
const ID = (c: string) => c.repeat(32)
const riga = (nome: string, extra: Record<string, unknown> = {}) => ({
    fileId: ID('a'), nome, dimensione: 58, mime: 'text/csv', immagine: false, origine: 'allegato', versione: ID('b'), ...extra,
})
const CSV = 'id,articolo,pezzi\n1,viti M4,40\n2,dadi M4,40\n3,rondelle,80\n'

function pcFinto(items: unknown[], contenuto: Uint8Array = new TextEncoder().encode(CSV), guasto?: string) {
    const richieste: Array<{ op: string; args: Record<string, unknown> }> = []
    return {
        richieste,
        cliente: {
            async richiesta(op: string, args: Record<string, unknown>) {
                richieste.push({ op, args })
                if (op === 'file.list') return { items }
                if (op === 'file.read') {
                    if (guasto) throw Object.assign(new Error(guasto), { code: guasto })
                    const da = args.da as number; const q = args.quanti as number
                    const parte = contenuto.subarray(da, Math.min(contenuto.length, da + q))
                    return { dati: Buffer.from(parte).toString('base64url'), fine: da + parte.length >= contenuto.length }
                }
                throw Object.assign(new Error('nope'), { code: 'OPERATION_FAILED' })
            },
        },
    }
}

describe('anteprimaDalPc', () => {
    it('ALL-APRI-M08 il file allegato si trova per nome fra gli allegati e si legge in sola lettura, senza percorso', async () => {
        const pc = pcFinto([riga('ordini-dal-pad.csv', { fileId: ID('c') }), riga('ordini-dal-pad-2.csv', { dimensione: CSV.length }), riga('ordini-dal-pad-2.csv', { origine: 'modello', fileId: ID('d') })])
        expect(await anteprimaDalPc(pc.cliente, 's1', 'ordini-dal-pad-2.csv')).toEqual({ esito: 'testo', testo: CSV, mime: 'text/csv' })
        const lettura = pc.richieste.find((r) => r.op === 'file.read')!
        expect(lettura.args).toEqual({ sessionId: 's1', fileId: ID('a'), versione: ID('b'), da: 0, quanti: CSV.length })
        expect(pc.richieste.map((r) => r.op)).toEqual(['file.list', 'file.read'])
        expect(JSON.stringify(pc.richieste)).not.toContain('allegati/')
    })

    it('ALL-APRI-M09 nessun allegato con quel nome, o il PC dice che non c\'è più: «assente», mai un tocco muto', async () => {
        const vuoto = pcFinto([riga('altro.csv')])
        expect(await anteprimaDalPc(vuoto.cliente, 's1', 'ordini.csv')).toEqual({ esito: 'assente' })
        expect(vuoto.richieste.map((r) => r.op)).toEqual(['file.list'])
        const sparito = pcFinto([riga('ordini.csv')], undefined, 'FILE_GONE')
        expect(await anteprimaDalPc(sparito.cliente, 's1', 'ordini.csv')).toEqual({ esito: 'assente' })
    })

    it('ALL-APRI-M10 troppo grande, un\'immagine o byte che non sono testo: «non mostrabile», e il grande non si legge nemmeno', async () => {
        const grande = pcFinto([riga('dati.csv', { dimensione: PEZZO_REMOTO + 1 })])
        expect(await anteprimaDalPc(grande.cliente, 's1', 'dati.csv')).toEqual({ esito: 'non-mostrabile' })
        expect(grande.richieste.map((r) => r.op)).toEqual(['file.list'])
        const immagine = pcFinto([riga('foto.png', { immagine: true, mime: 'image/png' })])
        expect(await anteprimaDalPc(immagine.cliente, 's1', 'foto.png')).toEqual({ esito: 'non-mostrabile' })
        const binario = pcFinto([riga('dati.bin', { dimensione: 4, mime: 'application/octet-stream' })], Uint8Array.from([0x50, 0x4b, 0x00, 0x03]))
        expect(await anteprimaDalPc(binario.cliente, 's1', 'dati.bin')).toEqual({ esito: 'non-mostrabile' })
    })

    it('ALL-APRI-M11 due allegati con lo stesso nome: non si tira a indovinare quale', async () => {
        const doppio = pcFinto([riga('x.csv'), riga('x.csv', { fileId: ID('e') })])
        expect(await anteprimaDalPc(doppio.cliente, 's1', 'x.csv')).toEqual({ esito: 'ambiguo' })
        expect(doppio.richieste.map((r) => r.op)).toEqual(['file.list'])
    })
})

/*
 * ⛔ Owner 30/12/2026 («Sì, salva e condividi»): lo stesso allegato, trovato con la stessa regola del nome, scaricato sul dispositivo.
 */
function dispositivoFinto() {
    const byte: number[] = []
    const chiamate: string[] = []
    const nativo: NativoFileRemoti = {
        async preparaInvio() { throw new Error('mai') },
        async pezzoInvio() { throw new Error('mai') },
        async chiudiInvio() {},
        async iniziaScarico(o) { chiamate.push(`inizia ${o.pcId} ${o.fileId} ${o.versione}`); return { scaricoId: 'k1', ricevuti: byte.length } },
        async accodaScarico({ dati }) { byte.push(...Buffer.from(dati, 'base64url')); return { ricevuti: byte.length } },
        async concludiScarico() { chiamate.push('concludi'); return { percorsoLocale: '/cache/remoto-file/k1.bin', mime: 'text/plain', eseguibile: false, byte: byte.length } },
    }
    return { nativo, byte, chiamate }
}
const subito = async () => {}
const O = { pcId: 'pc1', sessionId: 's1', nome: 'ordini.csv' }

describe('scaricaAllegatoDalPc', () => {
    it('SALVA-01 la riga giusta di `file.list` si scarica intera sul dispositivo e torna col suo nome', async () => {
        const pc = pcFinto([riga('altro.csv', { fileId: ID('c') }), riga('ordini.csv', { dimensione: CSV.length })])
        const d = dispositivoFinto()
        const stati: StatoFileRemoto[] = []
        await expect(scaricaAllegatoDalPc(pc.cliente, d.nativo, O, (s) => stati.push(s), subito)).resolves
            .toEqual({ percorsoLocale: '/cache/remoto-file/k1.bin', mime: 'text/plain', eseguibile: false, nome: 'ordini.csv' })
        expect(Buffer.from(d.byte).toString()).toBe(CSV)
        expect(d.chiamate).toEqual([`inizia pc1 ${ID('a')} ${ID('b')}`, 'concludi'])
        expect(stati.at(-1)).toMatchObject({ stato: 'scaricato' })
    })

    it('SALVA-02 il file non c\'è (o la sua cartella è bloccata per questo dispositivo: il PC non lo elenca), oppure ce ne sono due: niente scarico', async () => {
        for (const [items, code] of [[[], 'FILE_ABSENT'], [[riga('ordini.csv'), riga('ordini.csv', { fileId: ID('e') })], 'FILE_AMBIGUOUS']] as const) {
            const pc = pcFinto([...items]); const d = dispositivoFinto()
            await expect(scaricaAllegatoDalPc(pc.cliente, d.nativo, O, () => {}, subito)).rejects.toMatchObject({ code })
            expect(d.chiamate).toEqual([])
        }
    })

    it('SALVA-03 `FILE_GONE` durante lo scarico: riletto l\'elenco, «cambiato» se c\'è ancora, «non c\'è più» se è sparito', async () => {
        for (const [dopo, code] of [[[riga('ordini.csv', { versione: ID('f') })], 'FILE_CHANGED'], [[], 'FILE_ABSENT']] as const) {
            const pc = pcFinto([riga('ordini.csv')], undefined, 'FILE_GONE')
            const vera = pc.cliente.richiesta
            let elenchi = 0
            const cliente = { async richiesta(op: string, args: Record<string, unknown>) { return op === 'file.list' && ++elenchi > 1 ? { items: [...dopo] } : vera(op, args) } }
            await expect(scaricaAllegatoDalPc(cliente, dispositivoFinto().nativo, O, () => {}, subito)).rejects.toMatchObject({ code })
            expect(elenchi).toBe(2)
        }
    })

    it('SALVA-04 «Annulla» ferma subito, anche con una richiesta appesa o in attesa della rete: niente file, nessuno stato d\'errore', async () => {
        for (const appesa of ['file.list', 'file.read', 'rete'] as const) {
            const ferma = new AbortController()
            const pc = pcFinto([riga('ordini.csv')], undefined, appesa === 'rete' ? 'DISCONNECTED' : undefined)
            const vera = pc.cliente.richiesta
            const cliente = { richiesta: (op: string, args: Record<string, unknown>) => (op === appesa ? new Promise<never>(() => {}) : vera(op, args)) }
            const d = dispositivoFinto()
            const stati: string[] = []
            const p = scaricaAllegatoDalPc(cliente, d.nativo, { ...O, segnale: ferma.signal }, (s) => stati.push(s.stato), () => new Promise(() => {}))
            const esito = expect(p).rejects.toMatchObject({ code: 'CANCELLED' })
            await new Promise((ok) => setTimeout(ok, 5))
            ferma.abort()
            await esito
            expect(d.chiamate).not.toContain('concludi')
            expect(stati).not.toContain('errore')
        }
    })

    it('SALVA-05 annullato mentre il dispositivo scrive l\'ultimo pezzo: il file non si conclude', async () => {
        const ferma = new AbortController()
        const pc = pcFinto([riga('ordini.csv', { dimensione: CSV.length })]); const d = dispositivoFinto()
        const accoda = d.nativo.accodaScarico
        d.nativo.accodaScarico = async (o) => { const r = await accoda(o); ferma.abort(); return r }
        await expect(scaricaAllegatoDalPc(pc.cliente, d.nativo, { ...O, segnale: ferma.signal }, () => {}, subito)).rejects.toMatchObject({ code: 'CANCELLED' })
        expect(d.chiamate).not.toContain('concludi')
    })
})

describe('ponte.scaricaFile', () => {
    it('SALVA-06 c\'è solo dove il file si può tenere: nell\'app Android e sapendo di quale PC', async () => {
        const pc = pcFinto([riga('ordini.csv', { dimensione: CSV.length })]); const d = dispositivoFinto()
        const cliente = { ...pc.cliente, async iscrivi() { return { chiudi: async () => {} } }, onChiuso() {} } as unknown as Parameters<typeof creaPonteRemotoR4>[0]
        expect(creaPonteRemotoR4(cliente, { file: { pcId: 'pc1', nativo: () => null, attendi: subito } }).scaricaFile).toBeUndefined()
        expect(creaPonteRemotoR4(cliente, { file: { nativo: () => d.nativo, attendi: subito } }).scaricaFile).toBeUndefined()
        const ponte = creaPonteRemotoR4(cliente, { file: { pcId: 'pc1', nativo: () => d.nativo, attendi: subito } })
        await expect(ponte.scaricaFile!({ sessionId: 'sessione-1', nome: 'ordini.csv' })).resolves.toMatchObject({ nome: 'ordini.csv', eseguibile: false })
        await expect(ponte.scaricaFile!({ sessionId: '', nome: 'ordini.csv' })).rejects.toMatchObject({ code: 'FILE_NO_CONVERSATION' })
    })
})
