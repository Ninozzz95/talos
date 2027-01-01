/**
 * L'INTRO PARTE PRIMA DELL'APP (owner 30/12/2026: «c'è uno schermo grigio vuoto all'inizio, dovrebbe fare in modo che l'animazione
 * parta subito»).
 *
 * Il logo sta già scritto in `index.html` e questo modulo, che è un file a parte e piccolo, lo anima appena si carica: non aspetta
 * Vue, le traduzioni e il resto dell'app, che si montano sotto. `TalosBootLogo.vue` lo toglie quando l'intro è finita E l'app c'è.
 * ⛔ Qui non si importa niente dell'app: tornerebbe ad aspettarla. Il pacchetto lo separa `talos-intro-prima` in `vite.config.ts`.
 */
// Anche il disegno sta in questo file: con un import a parte partirebbe dopo, e l'aiutante degli import uscirebbe dal pezzo
// d'avvio dell'app, che si appesantirebbe di 2 KB.
import { play } from '../assets/intro/player.js'
import { runIntro } from '../assets/intro/start.js'

/** Il tema dell'ultima volta (lo scrive `stores/theme.ts`): quello vero arriva da un ponte asincrono, dopo il primo fotogramma. */
const RICORDO = 'talos.mobile.theme.mirror'
const COLORE = /^(?:#[\da-f]{3,8}|(?:rgb|hsl|oklch|color-mix|color)\([^;{}<>]{1,160}\))$/iu

function colora(segno: HTMLElement): void {
    try {
        const r = JSON.parse(localStorage.getItem(RICORDO) ?? 'null') as Record<string, unknown> | null
        const scuro = matchMedia('(prefers-color-scheme: dark)').matches
        // con «come il telefono» i colori ricordati valgono solo se il telefono è rimasto uguale
        if (!r || (r.mode === 'system' && r.scuro !== scuro)) return
        segno.dataset.chiaro = String(r.scuro === false)
        for (const nome of ['fondo', 'accento', 'testo']) {
            const valore = r[nome]
            if (typeof valore === 'string' && COLORE.test(valore.trim())) segno.style.setProperty(`--avvio-${nome}`, valore.trim())
        }
    } catch {
        // un archivio che non risponde: restano i colori di serie
    }
}

function parti(): void {
    const segno = document.getElementById('talos-avvio')
    const glifo = segno?.querySelector<HTMLElement>('[data-talos-glyph]')
    if ('TalosSonoLaBarra' in window) {
        segno?.remove() // la barra sopra le altre app non ha un'intro (lo dice `TalosBarraActivity`)
        return
    }
    if (!segno || !glifo || window.__talosAvvio) return
    colora(segno)
    let finita = (): void => {}
    const fine = new Promise<void>((risolvi) => { finita = risolvi })
    // due fotogrammi: il primo è uguale alla schermata di Android, dal secondo il logo si muove
    requestAnimationFrame(() => requestAnimationFrame(() => { segno.dataset.parte = '' }))
    const ferma = runIntro(glifo, () => ({ play }), finita)
    window.__talosAvvio = {
        segno,
        fine,
        togli() {
            ferma()
            segno.remove()
            delete window.__talosAvvio
        },
    }
}

if (document.getElementById('talos-avvio')) parti()
else document.addEventListener('DOMContentLoaded', parti, { once: true })
