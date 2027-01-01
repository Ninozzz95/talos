import { creaLettoreDelCodice } from '@/lib/chat/chiamateGrezze'
import { talosDoveSoloChiamate } from '@/lib/chat/codaDiChiamate'
import { talosParseInlineToolCalls } from '@/lib/chat/inlineToolCall'
import { talosRecuperaChiamateNude } from '@/lib/chat/localToolCalls'

/*
 * PAR-087: la chiamata che un modello con strumenti veri ha scritto a parole. Qui NON si legge per eseguirla: si decide solo che cosa
 * resta a schermo. Chi usa questo file non riceve mai un nome o degli argomenti, quindi non può farne un'azione per sbaglio.
 */

/** Sotto questa misura ciò che resta attorno non è un discorso: è un «Va bene.», una virgola, un a capo. */
const RESIDUO = 40
const GRAFFA = '\uFFFE'
const DUE_PUNTI = '\uFFFC'
const DI_PAROLE = /[\p{L}\p{N}]/u

/** Nel codice un esempio deve restare leggibile: si nascondono i due segni che lo farebbero sembrare una chiamata. */
function copriIlCodice(testo: string): string {
    const nelCodice = creaLettoreDelCodice()
    let coperto = ''
    for (const c of testo) {
        const dentro = nelCodice(c)
        coperto += dentro && c === '{' ? GRAFFA : dentro && c === ':' ? DUE_PUNTI : c
    }
    return coperto
}
const scopri = (testo: string): string => testo.replaceAll(GRAFFA, '{').replaceAll(DUE_PUNTI, ':')

/** Ciò che resta tolte le chiamate, o `null` se non ce n'è nessuna. */
function senzaChiamate(testo: string, offerti: ReadonlySet<string>): string | null {
    const lette = talosRecuperaChiamateNude(testo, offerti, true)
    return lette.calls.length ? lette.text : null
}
const soloChiamate = (testo: string, offerti: ReadonlySet<string>): boolean => {
    const resto = senzaChiamate(testo, offerti)
    return resto !== null && !DI_PAROLE.test(resto)
}

/** Prima di `inizio`, saltati spazi e parentesi quadre aperte, la frase non è finita. */
function attaccata(testo: string, inizio: number): boolean {
    let i = inizio - 1
    while (i >= 0 && ' \t['.includes(testo[i]!)) i -= 1
    return i < 0 || !'.!?…)\n'.includes(testo[i]!)
}

/** La risposta intera è un solo riquadro di codice: il suo contenuto. */
function dentroIlSoloRiquadro(testo: string): string | null {
    const segno = testo.slice(0, 3)
    const aCapo = testo.indexOf('\n')
    if ((segno !== '```' && segno !== '~~~') || aCapo < 0 || !testo.endsWith(`\n${segno}`)) return null
    const dentro = testo.slice(aCapo, -3)
    return dentro.includes(segno) ? null : dentro
}

/**
 * Il testo senza la chiamata scritta a parole, oppure `null`: non c'era, o era un esempio dentro un discorso, e allora non si
 * tocca niente. Si toglie quando è tutta la risposta, quando la chiude, o quando attorno resta solo un residuo. ⛔ Una frase che
 * finisce coi due punti la sta MOSTRANDO: nel dubbio resta visibile, tanto non parte in nessun caso.
 */
export function talosTogliLaChiamataScritta(testo: string, offerti: ReadonlySet<string>): string | null {
    const pulito = testo.trim()
    if (!pulito || offerti.size === 0 || pulito.includes(GRAFFA) || pulito.includes(DUE_PUNTI)) return null
    const riquadro = dentroIlSoloRiquadro(pulito)
    if (riquadro !== null) return soloChiamate(riquadro, offerti) ? '' : null

    const coperto = copriIlCodice(pulito)
    const resto = senzaChiamate(coperto, offerti)
    if (resto === null) return null
    if (!DI_PAROLE.test(resto)) return ''

    // In fondo alla risposta: dalla prima posizione in cui, fino alla fine, ci sono solo chiamate.
    const puoEssere = talosDoveSoloChiamate(coperto, offerti)
    for (const { index } of coperto.matchAll(/\{|^[ \t]*(?:tool_details|TOOL_CODE)\b/gim)) {
        if (attaccata(coperto, index) || !puoEssere(index) || !soloChiamate(coperto.slice(index), offerti)) continue
        const prosa = coperto.slice(0, index).trimEnd()
        return prosa.endsWith(':') ? null : scopri(prosa)
    }
    return resto.length <= RESIDUO && !resto.includes(':') ? scopri(resto) : null
}

/**
 * La risposta finita di un modello con strumenti veri: il testo da mostrare, e se dentro c'era una chiamata scritta a parole.
 * `blocchi` sono quelli coi tag che il separatore ha già tolto dal testo. Torna un sì o un no, mai la chiamata.
 */
export function talosRispostaSenzaChiamataScritta(
    risposta: { text: string, calls?: readonly string[] },
    offerti: ReadonlySet<string>,
): { text: string, scritta: boolean } {
    const resto = talosTogliLaChiamataScritta(risposta.text, offerti)
    const coiTag = (risposta.calls ?? []).some((blocco) => talosParseInlineToolCalls(blocco).some((c) => offerti.has(c.name)))
    return { text: resto ?? risposta.text, scritta: resto !== null || coiTag }
}
