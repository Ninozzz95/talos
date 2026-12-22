import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
    fmtCortoR4, fmtCostoR4, titoloCareR4, vistaConsumoR4 as vistaR4, fmtTokenR4, leggiConsumoR4, percorsoConsumoR4, pluraleConsumoR4, rigaConsumoR4, statoDallaRispostaR4, testoConsumoR4,
    vistaConsumoR4, type StatoConsumoR4,
} from '@/lib/harness/r4/consumoR4'
import TESTI from '@/lib/harness/r4/testi/consumo-r4.json'

/**
 * ⛔ 029 Consumo sul telefono (owner 16/12/2026), solo lo schermo: i dati finti li ha calcolati il motore VERO della candidata del PC
 * 5b8a402e0 (`rapportoConsumo` + `righeRapportoConsumo`, nella busta della rotta `GET /api/v1/sessions/:id/consumo`).
 */
const dati = JSON.parse(readFileSync(resolve(__dirname, '..', '..', 'fixtures', 'consumo-sessione.json'), 'utf8')) as {
    origine: { commit: string }
    casi: Record<string, { stato: number; corpo: Record<string, unknown> }>
}
const caso = (nome: string): StatoConsumoR4 => statoDallaRispostaR4(dati.casi[nome].stato, JSON.stringify(dati.casi[nome].corpo))
const rapporto = (nome: string) => (dati.casi[nome].corpo as { data: Record<string, unknown> }).data

describe('consumo r4: i dati finti vengono dalla candidata', () => {
    it('dichiarano il commit e hanno i quattro casi', () => {
        expect(dati.origine.commit).toBe('5b8a402e0')
        expect(TESTI.origine.commit).toBe('227fa8356') // i testi seguono la cura del PC (giudice 16/12 15:38); i dati restano della candidata
        expect(Object.keys(dati.casi)).toEqual(expect.arrayContaining(['tuttoBene', 'rotture', 'vuoto', 'errore']))
    })
    it('i testi hanno le stesse chiavi in italiano e in inglese, coi plurali One/Many', () => {
        expect(Object.keys(TESTI.it).sort()).toEqual(Object.keys(TESTI.en).sort())
        expect(TESTI.it['riga.consigliOne']).toBe('{n} consiglio per spendere meno')
        expect(TESTI.en['riga.consigliMany']).toBe('{n} tips to spend less')
    })
})

describe('consumo r4: lettura della rotta', () => {
    it('tutto bene: pronto, nessuna rottura, «Tutto bene»', () => {
        const s = caso('tuttoBene')
        expect(s.stato).toBe('pronto')
        const riga = rigaConsumoR4(s, 'it')
        expect(riga.frase).toBe('Tutto bene')
        expect(riga.tono).toBe('ok')
        expect(riga.riusata).toMatch(/^\d+%$/u)
        expect(rigaConsumoR4(s, 'en').frase).toBe('All good')
    })
    it('vuoto: nessuna richiesta, lo dice invece di numeri a zero', () => {
        const s = caso('vuoto')
        expect(s.stato).toBe('vuoto')
        const riga = rigaConsumoR4(s, 'it')
        expect(riga.riusata).toBe('—')
        expect(riga.tono).toBe('spento')
        expect(riga.frase).toBe('Ancora nessuna richiesta in questa sessione: il consumo si riempie col lavoro.')
    })
    it('errore del PC: «Non riesco a leggere il consumo…» e «—»', () => {
        const s = caso('errore')
        expect(s).toEqual({ stato: 'errore' })
        expect(rigaConsumoR4(s, 'it')).toMatchObject({ token: '—', riusata: '—', frase: 'Non riesco a leggere il consumo di questa sessione.' })
        expect(rigaConsumoR4(s, 'en').frase).toBe('I cannot read the usage of this session.')
    })
    it('404 senza sessione sparita: il PC è di prima, serve aggiornare TALOS sul PC', () => {
        expect(caso('pcVecchio')).toEqual({ stato: 'pcVecchio' })
        expect(rigaConsumoR4(caso('pcVecchio'), 'it').frase).toBe('Per vedere il consumo serve aggiornare TALOS sul PC.')
        expect(rigaConsumoR4(caso('pcVecchio'), 'en').frase).toBe('To see the usage, update TALOS on the PC.')
        expect(caso('sessioneSparita')).toEqual({ stato: 'errore' })
    })
    it('corpo rotto o senza totali: errore, mai un numero finto', () => {
        expect(statoDallaRispostaR4(200, 'non json')).toEqual({ stato: 'errore' })
        expect(statoDallaRispostaR4(200, JSON.stringify({ ok: true, data: { chiamate: 3 } }))).toEqual({ stato: 'errore' })
    })
    it('la lettura chiede la rotta giusta e non lancia mai', async () => {
        const chiesti: string[] = []
        const s = await leggiConsumoR4(async (r) => { chiesti.push(r.percorso); return { stato: dati.casi.rotture.stato, corpo: JSON.stringify(dati.casi.rotture.corpo) } }, 'a b')
        expect(chiesti).toEqual([percorsoConsumoR4('a b')])
        expect(chiesti[0]).toBe('/api/v1/sessions/a%20b/consumo')
        expect(s.stato).toBe('pronto')
        expect(await leggiConsumoR4(async () => { throw new Error('rete') }, 'x')).toEqual({ stato: 'errore' })
        expect(await leggiConsumoR4(async () => ({ stato: 200, corpo: '{}' }), null)).toEqual({ stato: 'nuova' })
    })
})

describe('consumo r4: la vista (vistaConsumo del PC)', () => {
    it('rotture con la causa, in ordine di tempo, con la parola della causa', () => {
        const v = vistaConsumoR4(rapporto('rotture'), 'it')!
        expect(v.perdite.map((p) => p.codice)).toEqual(['istruzioni', 'modello', 'scadenza', 'istruzioni'])
        expect(v.perdite[0].causa).toBe('È cambiata una regola')
        expect(v.perdite[1].causa).toBe('Hai cambiato modello')
        expect(v.perdite[2].causa).toBe('Pausa lunga')
        expect(v.perdite[3].causa).toBe('È cambiata una regola (e altro)')
        expect(v.perdite.every((p) => p.costo.startsWith('+'))).toBe(true)
        expect(vistaConsumoR4(rapporto('rotture'), 'en')!.perdite[1].causa).toBe('You changed model')
    })
    it('un consiglio al singolare, più consigli al plurale', () => {
        const v = vistaConsumoR4(rapporto('rotture'), 'it')!
        expect(v.consigli).toHaveLength(1)
        expect(v.tono).toBe('att')
        expect(v.frase).toBe('1 consiglio per spendere meno')
        const r = rapporto('rotture') as { consigli: unknown[] }
        const due = vistaConsumoR4({ ...r, consigli: [...r.consigli, ...r.consigli] }, 'en')!
        expect(due.frase).toBe('2 tips to spend less')
        expect(pluraleConsumoR4('riga.consigliOne', 'riga.consigliMany', 1, 'en')).toBe('1 tip to spend less')
    })
    it('sotto-agenti, richieste più care, modelli e numeri esatti', () => {
        const v = vistaConsumoR4(rapporto('rotture'), 'it', { nomeAgente: (id) => `agente ${id.slice(-4)}` })!
        expect(v.agenti).toHaveLength(1)
        expect(v.agenti[0]).toMatchObject({ t: 'agente 91aa', richieste: 2 })
        expect(v.care.length).toBeGreaterThan(0)
        expect(v.esatti.map((e) => e[0])).toEqual(['esatti.nuovo', 'esatti.riusata', 'esatti.salvata', 'esatti.scritto'])
        expect(v.modelli).toContain('claude-opus-4-1')
        expect(v.barre.length).toBeGreaterThan(0)
    })
    it('niente rapporto: niente vista', () => {
        expect(vistaConsumoR4(null, 'it')).toBeNull()
        expect(vistaConsumoR4([], 'it')).toBeNull()
    })
})

describe('consumo r4: numeri e testi', () => {
    it('token in milioni e in mila, nelle due lingue', () => {
        expect(fmtTokenR4(2_590_000, 'it')).toBe('2,59 milioni')
        expect(fmtTokenR4(412_300, 'it')).toBe('412 mila')
        expect(fmtCortoR4(2_590_000, 'it')).toBe('2,59 M')
        expect(fmtTokenR4(840, 'en')).toBe('840')
    })
    it('la chiave che manca torna grezza, l italiano mancante cade sull inglese', () => {
        expect(testoConsumoR4('non.esiste', 'it')).toBe('non.esiste')
        expect(testoConsumoR4('titolo', 'it-IT')).toBe('Consumo della sessione')
        expect(testoConsumoR4('titolo', 'de')).toBe('Session usage')
    })
})

describe('consumo r4: allineato alla cura del PC 227fa8356 (giudice 16/12 15:24 e 15:38)', () => {
    it('il costo come fmtCosto del PC: zero vero 0,00; da 0,01 due decimali; sotto due cifre significative; sotto 0,0001 «meno di»; assente niente', () => {
        const nbsp = (x: string | null) => x?.replace(/\s/gu, ' ') ?? x
        expect(nbsp(fmtCostoR4(0, 'it'))).toBe('0,00 USD')
        expect(nbsp(fmtCostoR4(1.234, 'it'))).toBe('1,23 USD')
        expect(nbsp(fmtCostoR4(0.01, 'it'))).toBe('0,01 USD')
        expect(nbsp(fmtCostoR4(0.002_604_3, 'it'))).toBe('0,0026 USD')
        expect(nbsp(fmtCostoR4(0.000_05, 'it'))).toBe('meno di 0,0001 USD')
        expect(fmtCostoR4(0.002_604_3, 'en')).toBe('$0.0026')
        expect(fmtCostoR4(0.000_05, 'en')).toBe('less than $0.0001')
        expect(fmtCostoR4(null, 'it')).toBeNull()
        expect(fmtCostoR4(undefined, 'en')).toBeNull()
        for (let v = 1e-9; v < 999; v *= 3.7) expect(nbsp(fmtCostoR4(v, 'it'))).not.toBe('0,00 USD')
    })
    it('«Le N richieste più care» col numero vero, al singolare se è una sola', () => {
        expect(titoloCareR4({ care: [{}, {}] } as never, 'it')).toBe('Le 2 richieste più care')
        expect(titoloCareR4({ care: [{}] } as never, 'it')).toBe('La richiesta più cara')
        expect(titoloCareR4({ care: [{}, {}, {}, {}, {}] } as never, 'en')).toBe('The 5 most expensive requests')
        expect(titoloCareR4({ care: [{}] } as never, 'en')).toBe('The most expensive request')
        const v = vistaR4(caso('rotture').rapporto as Record<string, unknown>, 'it')
        expect(titoloCareR4(v, 'it')).toBe(v.care.length === 1 ? 'La richiesta più cara' : `Le ${v.care.length} richieste più care`)
    })
    it('le migliaia: «{n} mila» in italiano (anche nel grafico); l inglese come il PC', () => {
        expect(fmtTokenR4(50_000, 'it')).toBe('50 mila')
        expect(testoConsumoR4('grafico.mila', 'it', { n: 50 })).toBe('50 mila')
        expect(fmtTokenR4(50_000, 'en')).toBe('50k')
    })
    it('i testi sono gli STESSI del PC curato (origine 227fa8356) e la chat nuova ha la sua frase', () => {
        expect(TESTI.origine.commit).toBe('227fa8356')
        expect(testoConsumoR4('board.sessioneNuovaVuota', 'it')).toBe('Questa conversazione non ha ancora richieste: il consumo compare dal primo messaggio.')
        expect(rigaConsumoR4({ stato: 'nuova' }, 'en').frase).toBe('This conversation has no requests yet: usage shows up after the first message.')
    })
})
