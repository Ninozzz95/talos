import { talosCurrentLocale } from '@/i18n'
import { talosEtichettaAsciutta } from '@/lib/agent/passoDelloSchermo'

/**
 * ⭐ Riga 18 — IL «SÌ» ESPLICITO DELLA PERSONA PER UN PASSO DELICATO, uno e una volta sola.
 *
 * Una corsa fermata davanti a un pagamento, a una cancellazione definitiva o a un invio non chiesto dà al modello il testo del passo
 * ([talosPassoDaConsentire]). Se la persona dice sì, il modello richiama `device_screen_drive` con `consenti_passo` = quel testo: quella
 * chiamata mostra SEMPRE la scheda del consenso (anche con «Consenti sempre», vedi `confermaOgniVoltaSe` in `schermoTools.ts`), e solo
 * dopo il sì sulla scheda il tool affida il testo qui. La corsa lo prende UNA volta ([talosPrendiIlSi]) e lo usa per un solo passo con
 * la stessa protezione e la stessa etichetta. Password, segreti e controlli anti-robot non si consentono mai: li fa la persona.
 *
 * ⛔ Perché un posto a parte e non un argomento di `guida(obiettivo)`: la cucitura `guida` sta in `chatController.ts`, che è pezzo
 * d'AVVIO, misurato a 668.986 byte su un tetto di 669.000. Un argomento in più lì si fa pagare a tutti all'apertura dell'app; questo
 * modulo si carica col toolset, a richiesta.
 *
 * ⛔⛔ Cura del revisore (09/12/2026, punto 3): le chiamate dello stesso giro del modello partono IN PARALLELO (`agentLoop.ts`,
 * `TALOS_AGENT_MAX_PARALLEL`), e con un posto solo il sì di una chiamata poteva finire nella corsa di un'altra, o essere svuotato
 * dal `finally` dell'altra prima di essere letto. Ora:
 *   - IL VOLANTE: una corsa sola alla volta sul dispositivo ([talosPrendiIlVolante]); la seconda chiamata contemporanea si
 *     rifiuta, non aspetta e non si accoda (due mani sullo stesso schermo si annullano a vicenda);
 *   - IL SÌ È DI UNA CHIAMATA: si affida con l'id della chiamata che ha il volante, e la corsa lo prende solo se quella chiamata
 *     ha ancora il volante. Chi lascia il volante si porta via anche il sì.
 *
 * Come Hermes (`tools/computer_use/tool.py:341-352`: il permesso ha la chiave dell'azione, `cua:<action>:<mode>`, e un permesso di
 * sessione non copre un'altra modalità) e Codex (`codex-rs/core/src/exec_policy.rs:891-905`: il comando pericoloso chiede sempre).
 */
let volante: string | null = null
let siAffidato: { chiamata: string, passo: string } | undefined

/** Il tool, PRIMA di ogni attesa: prende il volante per la sua chiamata. `false` = c'è già una corsa, questa non parte. */
export function talosPrendiIlVolante(chiamata: string): boolean {
    if (volante !== null) return false
    volante = chiamata
    siAffidato = undefined
    return true
}

/** Il tool, sempre (`finally`): lascia il volante, e il sì non letto se ne va con lui. Una chiamata che non lo ha non tocca niente. */
export function talosLasciaIlVolante(chiamata: string): void {
    if (volante !== chiamata) return
    volante = null
    siAffidato = undefined
}

/** Il tool, solo dopo il sì sulla scheda: il passo consentito per la corsa di QUESTA chiamata (`undefined` = nessuno). */
export function talosAffidaIlSi(chiamata: string, passo: string | undefined): void {
    if (volante !== chiamata) return
    siAffidato = passo !== undefined ? { chiamata, passo } : undefined
}

/** La corsa, una volta all'inizio: prende il sì e lo toglie. Vale solo se la chiamata che l'ha affidato ha ancora il volante. */
export function talosPrendiIlSi(): string | undefined {
    const si = siAffidato
    siAffidato = undefined
    return si !== undefined && volante !== null && si.chiamata === volante ? si.passo : undefined
}

const NOMI_DEL_PASSO = {
    it: {
        pagamento: 'Pagamento', cancellazione: 'Cancellazione', invio: 'Invio', apre: '«', chiude: '»', senzaNome: '(pulsante senza nome)',
        app: 'app', importi: 'importi', a: 'a',
    },
    en: {
        pagamento: 'Payment', cancellazione: 'Deletion', invio: 'Send', apre: '“', chiude: '”', senzaNome: '(unnamed button)',
        app: 'app', importi: 'amounts', a: 'to',
    },
} as const

/** Le sole protezioni che la persona può consentire con un sì: le altre (segreti, anti-robot, consensi) le fa lei. */
export type TalosProtezioneConsentibile = 'pagamento' | 'cancellazione' | 'invio'

export function talosConsentibile(protezione: string | null): protezione is TalosProtezioneConsentibile {
    return protezione === 'pagamento' || protezione === 'cancellazione' || protezione === 'invio'
}

/**
 * ⛔ Riga 18, cura del revisore (punto 5): l'IMPRONTA del passo, come il PC ricorda il sì a un pagamento solo davanti allo STESSO
 * pagamento (`harness-ui/src/computer-use/protezioni.mjs:1402-1404`: stessa finestra, stesso pulsante, stessa cifra, stesso
 * destinatario). Qui entra nel testo del passo: la persona la legge sulla scheda, e un altro importo, un'altra app o un altro
 * destinatario fanno un altro testo, cioè un'altra domanda.
 */
export interface TalosImprontaDelPasso {
    /** Il pacchetto dell'app in primo piano. */
    app?: string
    /** Gli importi a schermo, già scritti uguali per tutti («23.50 EUR»), in ordine. */
    importi?: readonly string[]
    /** Il destinatario letto nei campi («Beneficiario», «A», «To»…), mai da un campo segreto. */
    destinatario?: string
}

/**
 * Il testo del passo che la persona può consentire: ciò che il modello copia in `consenti_passo`, ciò che la scheda mostra e ciò che
 * la corsa confronta col passo vero. Nella lingua dell'app, senza codici interni, con l'impronta del passo quando c'è.
 */
export function talosPassoDaConsentire(
    protezione: TalosProtezioneConsentibile,
    etichetta: string,
    lingua: string = talosCurrentLocale(),
    impronta?: TalosImprontaDelPasso,
): string {
    const n = /^it(?:-|$)/iu.test(lingua) ? NOMI_DEL_PASSO.it : NOMI_DEL_PASSO.en
    const nome = talosEtichettaAsciutta(etichetta)
    const parti = [`${n[protezione]}: ${nome ? `${n.apre}${nome}${n.chiude}` : n.senzaNome}`]
    if (impronta?.app) parti.push(`${n.app} ${impronta.app}`)
    if (impronta?.importi && impronta.importi.length > 0) parti.push(`${n.importi} ${impronta.importi.join(', ')}`)
    if (impronta?.destinatario) parti.push(`${n.a} ${impronta.destinatario}`)
    return parti.join(' · ')
}

/**
 * Lo stesso passo? Contano le parole: spazi in più, forma Unicode e forma delle virgolette no (il modello ricopia il testo, la
 * tastiera lo ricompone). Cura del revisore (punto 10): «», “”, „‟ e " sono la stessa virgoletta, ‘’ e ' lo stesso apostrofo.
 */
const VIRGOLETTE = /[«»“”„‟"″〝〞＂]/gu
const APOSTROFI = /[‘’‚‛′＇]/gu
export function talosStessoPasso(a: string, b: string): boolean {
    const norma = (s: string) => s.normalize('NFC').replace(VIRGOLETTE, '"').replace(APOSTROFI, "'").replace(/\s+/gu, ' ').trim()
    return norma(a) === norma(b)
}
