/**
 * La colonna di sinistra del Codice (le sessioni) che si apre e si chiude dal suo pulsante, col tempo dei fogli dell'app.
 *
 * Come il pannello di destra (`useTalosPannelloLaterale.ts`): le misure cambiano UNA volta sola, poi si muove il bordo del
 * Codice (un ritaglio che scopre o copre la colonna) e scivolano titolo e conversazione. Il Codice sta SOPRA la colonna
 * (`TalosMobileToolSheet.vue`), perciò è lui la tenda.
 *
 * Si muove solo dopo il tocco sul pulsante: trascinare il bordo, ruotare, leggere le impostazioni all'avvio restano immediati.
 */
import { onScopeDispose, watch, type Ref } from 'vue'
import { allaFine, centroDi, CURVA_USCITA, entraPannello, muovi, puoMuoversi, spegni, strada } from './talosMovimenti'

/** Oltre questo il cambio non è più la risposta al tocco. */
const RISPOSTA_AL_TOCCO_MS = 1_000

interface Partenza {
    quando: number
    bordo: number
    centro: number | null
    titolo: number | null
    elenco: { top: string; left: string; width: string; height: string } | null
}

export function useTalosBarraPieghevole(opzioni: {
    barra: Ref<HTMLElement | null>
    testa: Ref<HTMLElement | null>
    chiusa: () => boolean
    larghezza: () => number
}) {
    const { barra, testa } = opzioni
    let partenza: Partenza | null = null
    let uscente: { el: HTMLElement; fatto: () => void } | null = null
    let inCorso: { tenda: Animation; da: number; a: number; ferma: () => void } | null = null

    const codice = () => document.querySelector<HTMLElement>('[data-talos-accanto-alla-barra]')
    const centro = () => codice()?.querySelector<HTMLElement>('[data-talos-segue-il-centro]') ?? null
    /** La testata a sinistra (freccia, titolo, segno): un passo solo per tutti, così nessuno passa sopra l'altro. */
    const testata = () => [...(codice()?.querySelectorAll<HTMLElement>('[data-talos-segue-la-barra]') ?? [])]
    const elenco = () => barra.value?.querySelector<HTMLElement>(':scope > [data-talos-elenco-della-barra]') ?? null

    /** Al tocco, prima che cambi qualcosa: dove si vede ogni cosa adesso, anche a metà di un movimento. */
    function tocco(): void {
        partenza = null
        const host = barra.value
        if (!puoMuoversi(host, 'sheet') || !codice()) return
        const r = host.getBoundingClientRect()
        const lista = elenco()
        const c = centro()
        partenza = {
            quando: performance.now(),
            bordo: inCorso ? inCorso.da + (inCorso.a - inCorso.da) * strada(inCorso.tenda) : r.right,
            centro: c ? centroDi(c) : null,
            titolo: testata()[0]?.getBoundingClientRect().left ?? null,
            elenco: lista ? {
                top: `${lista.offsetTop}px`, left: `${lista.offsetLeft}px`,
                width: `${lista.offsetWidth}px`, height: `${lista.offsetHeight}px`,
            } : null,
        }
    }

    /** L'elenco che si chiude resta al suo posto, spento, mentre il Codice lo copre. */
    function esceElenco(el: Element, fatto: () => void): void {
        if (!partenza?.elenco || !(el instanceof HTMLElement) || !opzioni.chiusa()) return fatto()
        Object.assign(el.style, { position: 'absolute', flex: 'none', ...partenza.elenco })
        spegni(el)
        uscente = { el, fatto }
    }

    function parti(p: Partenza, via: typeof uscente): boolean {
        const host = barra.value
        const tenda = codice()
        const corpo = tenda?.querySelector<HTMLElement>('[data-testid="mobile-screen-body"]')
        if (!host || !tenda || !corpo) return false
        const largaOra = host.getBoundingClientRect().width
        const bordo = host.getBoundingClientRect().right
        const passo = Math.abs(bordo - p.bordo)
        if (passo < 1) return false
        const chiude = bordo < p.bordo
        const nome = chiude ? 'sheet-exit' as const : 'sheet' as const
        const curva = chiude ? CURVA_USCITA : undefined
        const c = centro()
        const t = testata()
        const dCentro = c && p.centro !== null ? p.centro - centroDi(c) : 0
        const dTitolo = t[0] && p.titolo !== null ? p.titolo - t[0].getBoundingClientRect().left : 0

        if (chiude) {
            // La colonna resta larga sotto la tenda, senza spingere niente; la sua testa è già quella stretta.
            if (testa.value) testa.value.style.width = `${testa.value.offsetWidth}px`
            host.style.width = `${largaOra + passo}px`
            host.style.marginRight = `${-passo}px`
        } else {
            // Il Codice arriva ancora fin dov'era, col contenuto già al posto nuovo: la tenda ha qualcosa da ritirare.
            tenda.style.left = `calc(var(--talos-tablet-rail, 0px) - ${passo}px)`
            corpo.style.paddingLeft = `${passo}px`
        }
        const largo = `inset(0px 0px 0px ${passo}px)`
        const pieno = 'inset(0px 0px 0px 0px)'
        const principale = muovi(tenda, [{ clipPath: chiude ? largo : pieno }, { clipPath: chiude ? pieno : largo }], nome, curva)
        const corse: Animation[] = [principale]
        for (const [el, dx] of [[c, dCentro] as const, ...t.map((pezzo) => [pezzo, dTitolo] as const)]) {
            if (el && Math.abs(dx) >= 0.5) corse.push(muovi(el, [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], nome, curva))
        }
        if (via) corse.push(muovi(via.el, [{ opacity: 1 }, { opacity: 0 }], nome, curva))
        for (const el of [testa.value, chiude ? null : elenco()]) {
            const corsa = entraPannello(el)
            if (corsa) corse.push(corsa)
        }
        let finito = false
        const ferma = () => {
            if (finito) return
            finito = true
            inCorso = null
            for (const corsa of corse) corsa.cancel()
            if (testa.value) testa.value.style.width = ''
            host.style.width = `${opzioni.larghezza()}px`
            host.style.marginRight = ''
            tenda.style.left = 'var(--talos-tablet-rail, 0px)'
            corpo.style.paddingLeft = ''
            via?.fatto()
        }
        for (const corsa of corse.slice(1)) corsa.finished.catch(() => undefined)
        inCorso = { tenda: principale, da: p.bordo, a: bordo, ferma }
        allaFine(principale, ferma)
        return true
    }

    watch([opzioni.chiusa, opzioni.larghezza], ([chiusa], [era]) => {
        const p = partenza
        const via = uscente
        partenza = null
        uscente = null
        inCorso?.ferma()
        const risponde = chiusa !== era && p !== null && performance.now() - p.quando < RISPOSTA_AL_TOCCO_MS
        if (!risponde || !parti(p, via)) via?.fatto()
    }, { flush: 'post' })

    onScopeDispose(() => { inCorso?.ferma(); uscente?.fatto() })
    return { tocco, esceElenco }
}
