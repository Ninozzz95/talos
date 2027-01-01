/**
 * ⛔ 029 «TALOS misura il proprio consumo» sul telefono (owner 16/12/2026), SOLO lo schermo: la riga sopra la casella del Codice r4 e la
 * scheda «Consumo» del pannello ▤. La vista è la copia in TS di `vistaConsumo` del PC (`harness-ui/frontend/src/components/
 * consumo-pannello.js:27-190` @ 5b8a402e0); i testi sono quelli di `i18n/testi/consumo.js` allo stesso commit (`testi/consumo-r4.json`).
 *
 * Lo schermo legge SOLO la rotta `GET /api/v1/sessions/:id/consumo` (il rapporto di `rapporto-consumo.mjs` del PC). Quattro stati, mai un
 * numero finto: `pronto` (il rapporto), `vuoto` (nessuna richiesta ancora), `pcVecchio` (la rotta non c'è: il TALOS del PC è di prima) e
 * `errore` (il PC risponde male o non risponde). Una sessione che il PC non conosce più (`session-not-found`) è un errore, non un PC vecchio.
 */
import testi from './testi/consumo-r4.json'
import { modelloLeggibileR4 } from './agentiEsterniR4'

type Tabella = Record<string, string>
const TESTI: { it: Tabella; en: Tabella } = { it: testi.it, en: testi.en }
/** Le sole frasi del telefono: il PC non ha una rotta mancante (è il suo motore) né un pannello che si apre su una sessione vuota. */
const TESTI_TELEFONO: { it: Tabella; en: Tabella } = {
    it: {
        'telefono.pcVecchio': 'Per vedere il consumo serve aggiornare TALOS sul PC.',
        'telefono.vuoto': 'Ancora nessuna richiesta in questa sessione: il consumo si riempie col lavoro.',
        'telefono.riprova': 'Riprova',
    },
    en: {
        'telefono.pcVecchio': 'To see the usage, update TALOS on the PC.',
        'telefono.vuoto': 'No requests in this session yet: the usage fills up as you work.',
        'telefono.riprova': 'Try again',
    },
}

const italiano = (lingua: string) => /^it(?:-|$)/iu.test(lingua)
const propria = (t: Tabella, k: string) => (Object.hasOwn(t, k) ? t[k] : undefined)

/** La voce `consumo.<chiave>` nella lingua, altrimenti l'inglese, altrimenti la chiave (come `t()` del PC). */
export function testoConsumoR4(chiave: string, lingua: string, valori?: Record<string, unknown>): string {
    const lingue = italiano(lingua) ? [TESTI.it, TESTI_TELEFONO.it, TESTI.en, TESTI_TELEFONO.en] : [TESTI.en, TESTI_TELEFONO.en]
    let frase: string | undefined
    for (const t of lingue) { frase = propria(t, chiave); if (frase !== undefined) break }
    if (frase === undefined) return chiave
    if (!valori) return frase
    return frase.replace(/\{([a-zA-Z0-9_]+)\}/g, (tutto, nome: string) => (nome in valori ? String(valori[nome]) : tutto))
}
const haTesto = (chiave: string) => propria(TESTI.en, chiave) !== undefined

/** `tn` del PC: la voce `One` o `Many` secondo le regole del plurale della lingua, con `{n}`. */
export function pluraleConsumoR4(uno: string, molti: string, n: number, lingua: string, valori?: Record<string, unknown>): string {
    const regole = new Intl.PluralRules(italiano(lingua) ? 'it' : 'en')
    return testoConsumoR4(regole.select(Number(n)) === 'one' ? uno : molti, lingua, { n, ...(valori ?? {}) })
}

/* ── Numeri (`consumo-pannello.js:20-56`) ── */
const localeNumeri = (lingua: string) => (italiano(lingua) ? 'it-IT' : 'en-US')
function numero(n: number, lingua: string, cifre = 0): string {
    return new Intl.NumberFormat(localeNumeri(lingua), { minimumFractionDigits: cifre, maximumFractionDigits: cifre }).format(n)
}
/** «2,59 milioni» / «412 mila» / «840». */
export function fmtTokenR4(n: unknown, lingua: string): string {
    const v = Math.max(0, Number(n) || 0)
    if (v >= 1e6) return testoConsumoR4('num.milioni', lingua, { n: numero(v / 1e6, lingua, 2) })
    if (v >= 1e3) return testoConsumoR4('num.mila', lingua, { n: numero(Math.round(v / 1e3), lingua) })
    return numero(v, lingua)
}
/** «2,59 M» / «412 mila». */
export function fmtCortoR4(n: unknown, lingua: string): string {
    const v = Math.max(0, Number(n) || 0)
    if (v >= 1e6) return testoConsumoR4('num.corto.milioni', lingua, { n: numero(v / 1e6, lingua, 2) })
    if (v >= 1e3) return testoConsumoR4('num.corto.mila', lingua, { n: numero(Math.round(v / 1e3), lingua) })
    return numero(v, lingua)
}
export function oraR4(ms: unknown): string | null {
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return null
    const d = new Date(ms)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export function durataR4(prima: unknown, ultima: unknown, lingua: string): string {
    if (typeof prima !== 'number' || typeof ultima !== 'number' || !Number.isFinite(prima) || !Number.isFinite(ultima) || ultima - prima < 60_000) {
        return testoConsumoR4('durata.subito', lingua)
    }
    const minuti = Math.round((ultima - prima) / 60_000)
    if (minuti < 60) return testoConsumoR4('durata.minuti', lingua, { m: minuti })
    return testoConsumoR4('durata.ore', lingua, { h: Math.floor(minuti / 60), m: minuti % 60 })
}
/**
 * Il costo, come `fmtCosto` della cura del PC (227fa8356, `consumo-pannello.js:57-64`): lo zero vero «0,00 USD»; da 0,01 due
 * decimali; da 0,0001 a 0,01 due cifre significative («0,0026 USD» / «$0.0026»); sopra zero e sotto 0,0001 «meno di 0,0001 USD»;
 * costo assente = `null`, cioè niente costo, mai «0,00».
 */
export function fmtCostoR4(valore: unknown, lingua: string): string | null {
    if (valore === null || valore === undefined || valore === '' || !Number.isFinite(Number(valore))) return null
    const v = Number(valore)
    const usd = (n: number, o: Intl.NumberFormatOptions) => new Intl.NumberFormat(localeNumeri(lingua), { style: 'currency', currency: 'USD', ...o }).format(n)
    if (v === 0 || Math.abs(v) >= 0.01) return usd(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    if (Math.abs(v) >= 0.0001) return usd(v, { maximumSignificantDigits: 2 })
    return testoConsumoR4('costo.sotto', lingua, { costo: usd(0.0001, { maximumSignificantDigits: 1 }) })
}
const costo = fmtCostoR4
const percento = (q: unknown) => (typeof q === 'number' && Number.isFinite(q) ? Math.round(q * 100) : null)

/* ── Dal rapporto alla vista (`consumo-pannello.js:58-190`) ── */
type Voce = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const voceDi = (codice: unknown) => String(codice ?? '').replace(/-([a-z0-9])/gu, (_, c: string) => c.toUpperCase())
function titoloCausa(codice: unknown, lingua: string): string {
    const k = voceDi(codice)
    return haTesto(`causa.${k}.titolo`) ? testoConsumoR4(`causa.${k}.titolo`, lingua) : String(codice ?? '?')
}
function dettCausa(codice: unknown, lingua: string): string {
    const k = voceDi(codice)
    return haTesto(`causa.${k}.dett`) ? testoConsumoR4(`causa.${k}.dett`, lingua) : testoConsumoR4('causa.altra.dett', lingua)
}
const REGOLE = new Set(['istruzioni', 'sistema', 'memoria', 'strumenti', 'abilita'])
const CAUSE_MISTE = new Set([...REGOLE, 'modello', 'fornitore'])
function testiConsiglio(c: Voce, lingua: string): { cosa: string; perche: string } {
    const t = (k: string, v?: Record<string, unknown>) => testoConsumoR4(k, lingua, v)
    const volte = pluraleConsumoR4('volteOne', 'volteMany', Number(c.numero) || 0, lingua)
    const p = percento(c.guadagno?.quota) ?? 0
    switch (c.codice) {
        case 'rotture-ripetute': {
            const cause: string[] = Array.isArray(c.cause) ? c.cause.filter((x: string) => CAUSE_MISTE.has(x)) : []
            if (cause.length > 1 && cause.length === c.cause.length && (cause.includes('modello') || cause.includes('fornitore'))) {
                const nomi = cause.map((x) => t(`consiglio.misto.${x}`))
                const elenco = nomi.length < 2 ? nomi.join('') : `${nomi.slice(0, -1).join(', ')} ${t('consiglio.misto.e')} ${nomi.at(-1)}`
                return { cosa: t('consiglio.misto.cosa'), perche: t('consiglio.misto.perche', { volte, cause: elenco }) }
            }
            const chiave = REGOLE.has(c.causa) ? 'regole' : voceDi(c.causa)
            if (['modello', 'fornitore', 'scadenza', 'regole', 'sconosciuta', 'servizio', 'compattazione', 'persaDalFornitore'].includes(chiave)) {
                return { cosa: t(`consiglio.${chiave}.cosa`), perche: t(`consiglio.${chiave}.perche`, { volte }) }
            }
            return { cosa: t('consiglio.altro.cosa'), perche: String(c.testo ?? '') }
        }
        case 'contesto-alto': return { cosa: t('consiglio.contesto.cosa'), perche: t('consiglio.contesto.perche', { p: c.percento ?? p }) }
        case 'ripetizioni': return { cosa: t('consiglio.ripetizioni.cosa'), perche: t('consiglio.ripetizioni.perche', { n: c.numero ?? 0 }) }
        case 'risultati-enormi': return { cosa: t('consiglio.enormi.cosa'), perche: t('consiglio.enormi.perche', { n: c.numero ?? 0 }) }
        case 'sotto-agenti': return { cosa: t('consiglio.agenti.cosa'), perche: t('consiglio.agenti.perche', { p: c.percento ?? p }) }
        case 'cache-bassa': return { cosa: t('consiglio.cache.cosa'), perche: t('consiglio.cache.perche', { p: c.percento ?? p }) }
        default: return { cosa: t('consiglio.altro.cosa'), perche: String(c.testo ?? '') }
    }
}
function testoGuadagno(g: Voce | undefined, codice: unknown, causa: unknown, lingua: string): string | null {
    if (codice === 'rotture-ripetute' && causa === 'compattazione') return null
    const token = codice !== 'rotture-ripetute' && Number.isFinite(g?.token) && g!.token > 0 ? fmtTokenR4(g!.token, lingua) : null
    const quota = percento(g?.quota)
    if (token && quota) return testoConsumoR4('consigli.guadagnoToken', lingua, { token, quota })
    if (token) return testoConsumoR4('consigli.guadagnoSoloToken', lingua, { token })
    if (quota) return testoConsumoR4('consigli.guadagnoQuota', lingua, { quota })
    return testoConsumoR4('consigli.guadagnoIgnoto', lingua)
}
const somma = (x: Voce | undefined) => (Number(x?.nonInCache) || 0) + (Number(x?.cacheLetta) || 0) + (Number(x?.cacheScritta) || 0) + (Number(x?.usciti) || 0)
const riuso = (x: Voce | undefined) => {
    const ing = (Number(x?.nonInCache) || 0) + (Number(x?.cacheLetta) || 0) + (Number(x?.cacheScritta) || 0)
    return ing ? Math.round((Number(x!.cacheLetta) || 0) / ing * 100) : 0
}

export interface ConsiglioR4 { codice: string; cosa: string; perche: string; gain: string | null }
export interface PerditaR4 { alle: number | null; causa: string; codice: string; ora: string; dett: string; costo: string }
export interface VoceCaraR4 { t: string; n: number; ora: string; r: number }
export interface AgenteConsumoR4 { t: string; n: number; richieste: number; r: number }
export interface BarraR4 { inizio: number; b: [number, number, number] }
export interface VistaConsumoR4 {
    chiamate: number; totale: number; tasso: number | null; tono: 'ok' | 'att'; frase: string; richieste: string; costo: string | null
    consigli: ConsiglioR4[]; perdite: PerditaR4[]; care: VoceCaraR4[]; agenti: AgenteConsumoR4[]; barre: BarraR4[]
    esatti: [string, string, number][]; modelli: string; sottoAgenti: { somma: number }
}

/** La vista di una sessione, pronta per lo schermo, nella lingua data (`vistaConsumo` del PC). */
export function vistaConsumoR4(rapporto: unknown, lingua: string, {
    nomeModello = (x: string) => x, nomeAgente = (id: string) => String(id).slice(0, 8),
}: { nomeModello?: (id: string) => string; nomeAgente?: (id: string) => string } = {}): VistaConsumoR4 | null {
    if (!rapporto || typeof rapporto !== 'object' || Array.isArray(rapporto)) return null
    const r = rapporto as Voce
    const t = (k: string, v?: Record<string, unknown>) => testoConsumoR4(k, lingua, v)
    const tot = r.totali ?? {}
    const totale = somma(tot)
    const chiamate = Number(r.chiamate ?? r.riassunto?.chiamate) || 0
    const tasso = percento(r.tassoCache)
    const nome = (m: unknown) => (m ? nomeModello(modelloLeggibileR4(String(m))) || String(m) : '?')

    const rotture: Voce[] = [...(Array.isArray(r.rotture) ? r.rotture : [])]
        .sort((a, b) => (Number.isFinite(a.alle) ? a.alle : Infinity) - (Number.isFinite(b.alle) ? b.alle : Infinity))
    const perdite = rotture.map((x) => {
        const cause = Array.isArray(x.causa) ? x.causa : [x.causa]
        const prima = titoloCausa(cause[0], lingua)
        return {
            alle: Number.isFinite(x.alle) ? x.alle as number : null,
            causa: cause.length > 1 ? t('perdite.altre', { causa: prima }) : prima,
            codice: String(cause[0]),
            ora: oraR4(x.alle) ?? t('perdite.oraIgnota'),
            dett: dettCausa(cause[0], lingua),
            costo: `+${fmtTokenR4(x.tokenPersi, lingua)}`,
        }
    })
    const consigli = (Array.isArray(r.consigli) ? r.consigli as Voce[] : [])
        .map((c) => ({ codice: String(c.codice), ...testiConsiglio(c, lingua), gain: testoGuadagno(c.guadagno, c.codice, c.causa, lingua) }))
    const care = (Array.isArray(r.piuCare) ? r.piuCare as Voce[] : []).slice(0, 5).map((c) => ({
        t: c.origine && c.origine !== 'sessione'
            ? t('care.agente', { agente: nomeAgente(c.origine), modello: nome(c.model) }) : t('care.sessione', { modello: nome(c.model) }),
        n: somma(c), ora: oraR4(c.alle) ?? t('perdite.oraIgnota'), r: riuso(c),
    }))
    const agenti = (Array.isArray(r.sottoAgenti?.elenco) ? r.sottoAgenti.elenco as Voce[] : [])
        .map((g) => ({ t: nomeAgente(String(g.id)), n: somma(g), richieste: Number(g.chiamate) || 0, r: riuso(g) }))

    const intervallo = Number(r.serie?.intervalloMs) || 300_000
    const punti = [...(Array.isArray(r.serie?.punti) ? r.serie.punti as Voce[] : [])].filter((p) => Number.isFinite(p.inizio)).sort((a, b) => a.inizio - b.inizio)
    const barre: BarraR4[] = []
    if (punti.length) {
        const inizio = punti[0].inizio as number
        const ultimo = Math.min(punti.at(-1)!.inizio, inizio + intervallo * 287)
        const perInizio = new Map(punti.map((p) => [p.inizio, p]))
        for (let s = inizio; s <= ultimo; s += intervallo) {
            const p = perInizio.get(s)
            barre.push({ inizio: s, b: p ? [(Number(p.cacheLetta) || 0) / 1e3, ((Number(p.nonInCache) || 0) + (Number(p.cacheScritta) || 0)) / 1e3, (Number(p.usciti) || 0) / 1e3] : [0, 0, 0] })
        }
    }
    const modelli: Voce[] = Array.isArray(r.modelli) ? r.modelli : []
    let testoModelli = t('esatti.nessunModello')
    if (modelli.length === 1) testoModelli = t('esatti.unModello', { modello: nome(modelli[0].model) })
    else if (modelli.length > 1) {
        testoModelli = [t('esatti.finoAlle', { modello: nome(modelli[0].model), ora: oraR4(modelli[1].primaAlle) ?? '?' }),
            ...modelli.slice(1).map((m) => t('esatti.poi', { modello: nome(m.model) }))].join(', ')
    }
    const costoDichiarato = costo(r.costoDichiarato ?? r.riassunto?.costoDichiarato, lingua)
    return {
        chiamate, totale, tasso,
        tono: consigli.length ? 'att' : 'ok',
        frase: consigli.length ? pluraleConsumoR4('riga.consigliOne', 'riga.consigliMany', consigli.length, lingua) : t('riga.tuttoBene'),
        richieste: pluraleConsumoR4('dopo.richiesteOne', 'dopo.richiesteMany', chiamate, lingua, { durata: durataR4(r.riassunto?.primaAlle, r.riassunto?.ultimaAlle, lingua) }),
        costo: costoDichiarato,
        consigli, perdite, care, agenti, barre,
        esatti: [
            ['esatti.nuovo', 'esatti.nuovoSpiega', Number(tot.nonInCache) || 0],
            ['esatti.riusata', 'esatti.riusataSpiega', Number(tot.cacheLetta) || 0],
            ['esatti.salvata', 'esatti.salvataSpiega', Number(tot.cacheScritta) || 0],
            ['esatti.scritto', 'esatti.scrittoSpiega', Number(tot.usciti) || 0],
        ],
        modelli: testoModelli,
        sottoAgenti: { somma: agenti.reduce((a, g) => a + g.n, 0) },
    }
}

/** Il titolo delle più care col numero vero (`titoloCare` del PC): «La richiesta più cara» / «Le {n} richieste più care». */
export function titoloCareR4(vista: Pick<VistaConsumoR4, 'care'>, lingua: string): string {
    return vista.care.length ? pluraleConsumoR4('sez.careOne', 'sez.careMany', vista.care.length, lingua) : testoConsumoR4('sez.care', lingua)
}

/* ── La lettura della rotta ── */
export type StatoConsumoR4 =
    | { stato: 'caricamento' }
    /** La chat nuova in attesa: nessuna sessione da leggere (mai quella di prima, cura del PC 227fa8356). */
    | { stato: 'nuova' }
    | { stato: 'pronto'; rapporto: Record<string, unknown> }
    | { stato: 'vuoto'; rapporto: Record<string, unknown> }
    | { stato: 'pcVecchio' }
    | { stato: 'errore' }

/** Il trasporto di r4 (`clienteR4.richiesta`): solo ciò che serve qui. */
export type RichiestaR4 = (r: { metodo: 'GET'; percorso: string }) => Promise<{ stato: number; corpo: string }>

export function percorsoConsumoR4(sessioneId: string): string {
    return `/api/v1/sessions/${encodeURIComponent(sessioneId)}/consumo`
}

/** La risposta della rotta (stato HTTP e corpo) nello stato dello schermo. */
export function statoDallaRispostaR4(stato: number, corpo: string): StatoConsumoR4 {
    let busta: Voce | null = null
    try { busta = JSON.parse(corpo) as Voce } catch { busta = null }
    if (stato === 404) {
        // la sessione non c'è più: è un errore di questa sessione, non un PC vecchio
        const motivo = busta?.error?.reason ?? busta?.error?.motivo
        return motivo === 'session-not-found' ? { stato: 'errore' } : { stato: 'pcVecchio' }
    }
    if (stato < 200 || stato >= 300) return { stato: 'errore' }
    const dati = busta?.data
    if (!dati || typeof dati !== 'object' || Array.isArray(dati) || !dati.totali || typeof dati.totali !== 'object') return { stato: 'errore' }
    const chiamate = Number(dati.chiamate ?? dati.riassunto?.chiamate) || 0
    return chiamate > 0 ? { stato: 'pronto', rapporto: dati } : { stato: 'vuoto', rapporto: dati }
}

/** `GET /api/v1/sessions/:id/consumo`: mai un'eccezione, sempre uno stato. */
export async function leggiConsumoR4(richiesta: RichiestaR4, sessioneId: string | null): Promise<StatoConsumoR4> {
    if (!sessioneId) return { stato: 'nuova' }
    try {
        const risposta = await richiesta({ metodo: 'GET', percorso: percorsoConsumoR4(sessioneId) })
        return statoDallaRispostaR4(risposta.stato, risposta.corpo)
    } catch {
        return { stato: 'errore' }
    }
}

/** La riga sopra la casella: «{token} token · memoria riusata {%} · Tutto bene / {n} consigli per spendere meno», o «—». */
export interface RigaConsumoR4 { token: string; riusata: string; frase: string; tono: 'ok' | 'att' | 'spento'; aria: string }
export function rigaConsumoR4(stato: StatoConsumoR4, lingua: string): RigaConsumoR4 {
    const t = (k: string, v?: Record<string, unknown>) => testoConsumoR4(k, lingua, v)
    const vista = stato.stato === 'pronto' || stato.stato === 'vuoto' ? vistaConsumoR4(stato.rapporto, lingua) : null
    const nessuno = t('riga.nessunDato')
    if (!vista) {
        const frase = stato.stato === 'pcVecchio' ? t('telefono.pcVecchio') : stato.stato === 'errore' ? t('pannello.errore') : stato.stato === 'nuova' ? t('board.sessioneNuovaVuota') : t('pannello.caricamento')
        return { token: nessuno, riusata: nessuno, frase, tono: 'spento', aria: t('riga.aria', { token: nessuno, riusata: nessuno, frase }) }
    }
    const token = fmtCortoR4(vista.totale, lingua)
    const riusata = vista.tasso == null ? nessuno : `${vista.tasso}%`
    const frase = stato.stato === 'vuoto' ? t('telefono.vuoto') : vista.frase
    return { token, riusata, frase, tono: stato.stato === 'vuoto' ? 'spento' : vista.tono, aria: t('riga.aria', { token: fmtTokenR4(vista.totale, lingua), riusata, frase }) }
}
