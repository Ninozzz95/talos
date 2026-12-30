/*
 * Row 34 (22/12/2026): a call written as text in the `<invoke name="...">` form at the tail of an answer (bare, or in one `<function_calls>`).
 * This file only RECOGNISES it; whether it runs is decided by the person's yes on the card, in the turn (`talosHarness.mjs`), for every model.
 * A call is: one, at the very end, at column zero, outside fences, quotes, `<pre>`, comments and inline code, with a name offered now. A doubt is text.
 * One pass over the answer: the regular expressions below are anchored, on a short slice, or have nothing to go back to. */
const INVOLUCRO = '<function_calls>', FINE_INVOLUCRO = '</function_calls>', CHIUDE = '</invoke>'
const APRE = '<invoke name="', DICHIARA = '<parameter name="'
const TETTO = 64 * 1024, MARGINE = 200 // the longest head, and the most that may follow the closing
const TESTA = /^(?:<function_calls>\s*)?<invoke name="([^"<>\s]{1,128})"\s*>/u
const PARAMETRO = /^\s*<parameter name="([^"<>\s]{1,64})"\s*>/u
/** What the screen and the history get in place of a call that was cut (Stop, error) or went over the cap. */
export const RISPOSTA_FERMATA = '\nThe answer was stopped here: the model was writing a tool call as text, and it was cut or too long. Nothing was run.'

/* Is the next line in the open? A fence closes only with the same margin; one in a list, in a quote or deeper is never trusted again. */
function creaStatoDelleRighe() {
    let recinto = null, citazione = false, codice = 0, perso = false
    return {
        libero: () => !perso && !recinto && !citazione && codice === 0,
        riga(r) {
            const t = r.trimEnd(), [tutto, margine, segno] = /^([ \t>*+\-.)\d]*)(`{3,}|~{3,}|)/u.exec(t), resto = t.slice(tutto.length)
            if (recinto) {
                if (!resto && segno.startsWith(recinto.segno)) { perso ||= margine !== recinto.margine; recinto = null }
            } else if (segno && !(segno[0] === '`' && resto.includes('`'))) {
                [recinto, citazione, codice] = [{ margine, segno }, false, 0]
                perso ||= !/^ {0,3}$/u.test(margine)
            } else {
                perso ||= /<pre\b|<!--/iu.test(t) // where they end is not followed
                citazione = t !== '' && (citazione || margine.includes('>'))
                if (!t) codice = 0
                for (const [apici] of t.matchAll(/`+/gu)) codice = codice === 0 ? apici.length : codice === apici.length ? 0 : codice
                if (t.includes('\\`')) codice = -1 // an escaped one: which is open cannot be told, so nothing until a blank line
            }
        },
    }
}

/* The parameters of the whole fragment, or null: closed, no key twice, no call inside a value, the wrapper closed if it was opened. */
function leggiInvoke(frammento) {
    const t = frammento.trim(), testa = TESTA.exec(t.slice(0, MARGINE)), parametri = new Map()
    let i = testa?.[0].length ?? t.length
    for (let p; (p = PARAMETRO.exec(t.slice(i, i + MARGINE))); ) {
        const da = i + p[0].length, a = t.indexOf('</parameter>', da), valore = t.slice(da, Math.max(a, da))
        if (a < 0 || parametri.has(p[1]) || [APRE, CHIUDE, '<parameter name='].some((s) => valore.includes(s))) return null
        parametri.set(p[1], valore)
        i = a + '</parameter>'.length
    }
    const coda = t.slice(i).trimStart(), dopo = coda.slice(CHIUDE.length).trim()
    return coda.startsWith(CHIUDE) && dopo === (t.startsWith(INVOLUCRO) ? FINE_INVOLUCRO : '') ? parametri : null
}
const TIPI = { integer: Number.isInteger, number: Number.isFinite, boolean: (v) => typeof v === 'boolean', array: Array.isArray, null: (v) => v === null,
    object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v) }
/** The arguments, only if every key is declared, the required ones are there and each value has its type; otherwise null. */
export function argomentiInvoke(frammento, schema) {
    const parametri = leggiInvoke(frammento), proprieta = schema?.properties ?? {}, argomenti = {}
    if (!parametri || !schema || (schema.required ?? []).some((k) => !parametri.has(k))) return null
    for (const [chiave, scritto] of parametri) {
        if (!Object.hasOwn(proprieta, chiave) || chiave === '__proto__') return null
        const { type, enum: ammessi } = proprieta[chiave] ?? {}, tipi = [type].flat(), testo = tipi.includes('string')
        try { argomenti[chiave] = testo ? scritto : JSON.parse(scritto) } catch { return null }
        if (!testo && !tipi.some((tipo) => TIPI[tipo]?.(argomenti[chiave]))) return null
        if (Array.isArray(ammessi) && !ammessi.includes(argomenti[chiave])) return null
    }
    return argomenti
}

/* The same characters, however they are written: entities (two levels), \uXXXX, width, invisible characters, spaces, backslashes, quotes, case. */
const NOMI = { '&lt': '<', '&gt': '>', '&quot': '"', '&amp': '&', '&apos': '"', '&nbsp': '' }
const SCRITTI = /&(?:lt|gt|quot|amp|apos|nbsp|#\d{1,8}|#x[\da-f]{1,8});?|\\u[\da-f]{4}/giu
function segno(scritto) {
    const s = scritto.toLowerCase().replace(';', ''), n = parseInt(s.replace(/^(?:&#|\\u)x?/u, ''), /^&#\d/u.test(s) ? 10 : 16)
    return NOMI[s] ?? (n <= 0x10ffff ? String.fromCodePoint(n) : '')
}
function piatto(testo) {
    const pulito = (s) => s.normalize('NFKC').replace(/[\p{Cf}\p{DI}]+/gu, '')
    const visti = new Map(), uno = (m) => visti.get(m) ?? visti.set(m, segno(m)).get(m)
    let s = pulito(testo)
    for (let i = 0; i < 2 && /[&\\]/u.test(s); i += 1) s = pulito(s.replace(SCRITTI, uno))
    return s.toLowerCase().replace(/\\(?!name=)[nrt]|\s+|\\/gu, '').replace(/["'`\u2018-\u201f\u2032\u00ab\u00bb]+/gu, '"')
}
const testoDi = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.map(testoDi).join('') : !c || typeof c !== 'object' ? ''
    : 'text' in c || 'content' in c ? testoDi(c.text) + testoDi(c.content) : JSON.stringify(c)
/* Is the head of an invoke of this tool in what the assistant did not write? Whatever its parameters: after an `<invoke`, any `name=` but a parameter's. */
function eCopiata(nome, messaggi) {
    const dove = piatto(messaggi.filter((m) => m && m.role !== 'assistant').map((m) => testoDi(m.content)).join('')), cercato = piatto(nome)
    for (let k = /<(?:[\w.-]{1,32}:)?invoke/u.exec(dove)?.index ?? dove.length; (k = dove.indexOf('name=', k + 1)) >= 0; ) {
        const da = dove[k + 5] === '"' ? k + 6 : k + 5, dopo = dove[da + cercato.length] ?? ''
        if (dove.startsWith(cercato, da) && !(da === k + 6 && /[\w.-]/u.test(dopo)) && !/[<:]parameter$/u.test(dove.slice(k - 10, k))) return true
    }
    return false
}
/** May this call be put to the person? Not if its arguments do not hold, nor if its head is in a message or in a tool result. */
export function invokePromuovibile(c, messaggi, attrezzi) {
    const a = attrezzi.find((x) => (x?.function?.name ?? x?.name) === c.nome)
    return argomentiInvoke(c.frammento, a?.function?.parameters ?? a?.parameters) !== null && !eCopiata(c.nome, messaggi)
}

/** The filter of the stream, same contract as `creaFiltroChiamataNelTesto`. Modes: libero, tenuto (a call may be coming), oltre (cap), spento. */
export function creaFiltroInvoke(nomiOfferti) {
    const offerti = new Set(Array.isArray(nomiOfferti) ? nomiOfferti : []), righe = creaStatoDelleRighe()
    let modo = offerti.size > 0 ? 'libero' : 'spento', riga = '', decisa = false // `riga` is out only once it does not begin a call
    let tenuto = '', nome = null, corpo = '', vista = '', fine = -1 // `corpo`: the first characters after the head
    const lascia = () => { const t = tenuto; tenuto = ''; modo = 'spento'; return t }
    const oltre = () => { tenuto = tenuto.slice(0, 4_000); modo = 'oltre'; return '' }
    function avanza(pezzo) {
        if (nome === null) {
            const t = tenuto.slice(0, MARGINE), m = TESTA.exec(t), inizio = t.replace(INVOLUCRO, '').trimStart()
            if (m ? !offerti.has(m[1]) : t.length === MARGINE || !APRE.startsWith(inizio.slice(0, APRE.length))) return lascia()
            if (!m) return ''
            nome = m[1]
            pezzo = tenuto.slice(m[0].length)
        }
        if (corpo.length < DICHIARA.length) corpo = (corpo + pezzo).trimStart().slice(0, DICHIARA.length)
        if (![DICHIARA, CHIUDE].some((s) => s.startsWith(corpo) || corpo.startsWith(s))) return lascia() // prose: not a call
        if (fine < 0) {
            const finestra = vista + pezzo, k = finestra.indexOf(CHIUDE)
            vista = finestra.slice(1 - CHIUDE.length)
            if (k < 0) return tenuto.length > TETTO ? oltre() : ''
            fine = tenuto.length - finestra.length + k + CHIUDE.length
            if (fine > TETTO) return oltre()
        }
        const dopo = tenuto.slice(fine)
        return dopo.length <= MARGINE && FINE_INVOLUCRO.startsWith(dopo.trim()) ? '' : lascia()
    }
    function scrivi(pezzo = '') {
        if (modo === 'spento') return pezzo
        if (modo === 'oltre' || !pezzo) return ''
        if (modo === 'tenuto') { tenuto += pezzo; return avanza(pezzo) }
        let fuori = '', parti = pezzo.split(/(?<=\n)/u)
        for (const [k, parte] of parti.entries()) {
            riga += parte
            if (decisa) fuori += parte
            else {
                const libero = righe.libero()
                if (libero && (riga.startsWith(APRE) || riga.startsWith(INVOLUCRO))) {
                    [modo, tenuto] = ['tenuto', riga + parti.slice(k + 1).join('')]
                    return fuori + avanza('')
                }
                decisa = !(libero && (APRE.startsWith(riga) || INVOLUCRO.startsWith(riga)))
                if (decisa) fuori += riga
            }
            if (parte.endsWith('\n')) { righe.riga(riga); riga = ''; decisa = false }
        }
        return fuori
    }
    /* cut before its end (Stop, error, token cap) or over 64 KB: what looks like a call goes to the journal, and the screen gets the line */
    function termina(interrotto, tagliata) {
        const t = tenuto || (modo === 'libero' && !decisa ? riga : ''), chiamata = { nome, forma: 'invoke', frammento: t }
        const tolta = !interrotto && modo === 'tenuto' && fine > 0 && leggiInvoke(t) ? chiamata : null
        const fermata = modo === 'oltre' || ((interrotto || (tagliata && !tolta)) && /^<(?:invoke|function_calls)/u.test(t)), grezzo = fermata ? RISPOSTA_FERMATA : t
        modo = 'spento'
        return { testo: tolta ? '' : grezzo, tolta, interrotta: fermata ? chiamata : null, grezzo }
    }
    return { scrivi, chiudi: (tagliata) => termina(false, tagliata), chiudiInterrotto: () => termina(true) }
}
/** The same reader on a whole text (an answer that did not come as a stream). */
export function codaInvoke(testo, nomiOfferti) {
    if (typeof testo !== 'string' || !testo.includes(CHIUDE)) return null
    const f = creaFiltroInvoke(nomiOfferti), prima = f.scrivi(testo), { tolta } = f.chiudi()
    return tolta && { ...tolta, pulito: prima.trimEnd() }
}
