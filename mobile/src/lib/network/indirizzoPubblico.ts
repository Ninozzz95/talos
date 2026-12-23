import { talosClassifyProviderEndpoint } from '@/lib/network/localEndpointPolicy'

/**
 * ⛔ 0.1.56 (audit dei rami non uniti, 11/12/2026, riga 45; cura di `d88da5720` rifatta sul codice di oggi): UN controllo per ogni
 * richiesta verso un indirizzo scelto dal modello o da un contenuto esterno, PRIMA della richiesta e DOPO ogni rinvio.
 *
 * Non è un terzo classificatore. Sono i due che c'erano, messi in fila in un posto solo:
 *  - `talosClassifyProviderEndpoint` (`localEndpointPolicy.ts`): forma, schema (solo http/https), niente credenziali nell'URL; per
 *    l'indirizzo che la PERSONA ha scritto nelle impostazioni anche la regola del chiaro (http solo verso un IP privato scritto);
 *  - `indirizzoNonPubblico` (spostato qui da `webTools.ts`, invariato): solo indirizzi pubblici, la stessa regola del lettore
 *    nativo (`TalosPublicAddressPolicy.java`), che resta il terzo livello per le pagine (DNS e ogni rinvio).
 *
 * «Salvo quelli che l'utente ha permesso»: l'unica eccezione è l'ORIGINE che la persona ha configurato (l'istanza SearXNG, un
 * endpoint di ricerca suo). Lì la rete di casa vale; un rinvio che ne esce torna sotto la regola pubblica.
 *
 * Concorrenti, nel codice (Hermes, copia del 11/12/2026): `utils/url_safety.py` (`async_is_safe_url`) prima della richiesta
 * (`tools/web_tools.py:426`) e di nuovo sull'indirizzo finale dopo i rinvii (`tools/web_tools_extract.py:208`,
 * `_final_url_refusal`); gli indirizzi privati solo se la persona li ha permessi (`_resolve_allow_private_urls`).
 */

/**
 * Un IPv4 pubblico? Le stesse famiglie del lettore nativo (`TalosPublicAddressPolicy.java`, `isPublicIpv4`): privati, loopback,
 * link-local, CGNAT, multicast e riservati, documentazione, benchmark e gli altri blocchi speciali IANA.
 */
function ipv4Pubblico([a = 0, b = 0, c = 0]: readonly number[]): boolean {
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false
    if ((a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)) return false
    if (a === 192 && (b === 0 || b === 2 || b === 168 || (b === 31 && c === 196) || (b === 52 && c === 193)
        || (b === 88 && c === 99) || (b === 175 && c === 48))) return false
    if ((a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)) return false
    return true
}

/** Gli otto gruppi di un IPv6 come lo scrive `new URL` (esadecimale compresso), o `null`. */
function gruppiIpv6(host: string): number[] | null {
    if (!/^[0-9a-f:]+$/u.test(host)) return null
    const [testa = '', coda, ...altro] = host.split('::')
    if (altro.length > 0) return null
    const parti = (testo: string) => (testo ? testo.split(':').map((g) => Number.parseInt(g, 16)) : [])
    const prima = parti(testa)
    const dopo = coda === undefined ? [] : parti(coda)
    const zeri = 8 - prima.length - dopo.length
    if (coda === undefined ? zeri !== 0 : zeri < 1) return null
    const gruppi = [...prima, ...Array<number>(coda === undefined ? 0 : zeri).fill(0), ...dopo]
    return gruppi.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? gruppi : null
}

/**
 * Un IPv6 pubblico? Come il lettore nativo (`TalosPublicAddressPolicy.isPublic`): solo 2000::/3, meno i blocchi speciali; l'IPv4
 * dentro ::ffff:0:0/96 e dentro 64:ff9b::/96 si ricontrolla. Tutto il resto (::1, ::, ::7f00:1 «compatibile», fc00::/7,
 * fe80::/10, multicast, 64:ff9b:1::/48) non è pubblico.
 */
function ipv6Pubblico(g: readonly number[]): boolean {
    const v4 = () => [g[6]! >> 8, g[6]! & 255, g[7]! >> 8, g[7]! & 255]
    if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return ipv4Pubblico(v4())
    if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0)) return ipv4Pubblico(v4())
    const primo = g[0]! >> 8
    if (primo < 0x20 || primo > 0x3f) return false
    if (g[0] === 0x2001 && ((g[1]! & 0xfe00) === 0 || g[1] === 0x0db8)) return false
    if (g[0] === 0x2002 || (g[0] === 0x3fff && (g[1]! & 0xf000) === 0)) return false
    return true
}

/**
 * Perché un indirizzo NON è pubblico, o `null`. Solo ciò che si legge nell'indirizzo scritto: credenziali, nomi locali e
 * indirizzi IP non pubblici, con la stessa regola del lettore nativo (`TalosPublicAddressPolicy.java`).
 *
 * ⛔ Il resto lo fa il lettore nativo, che è l'unico a leggere le pagine (`safeWebRead.ts`; fuori da Android si chiude):
 * controlla ogni risposta del nome (`TalosPublicDns`, così 127.0.0.1.nip.io si ferma) e ogni rinvio, al massimo 5, mai da
 * https a http (`TalosSafeWebClient.walk`). Questo controllo in anticipo dà al modello un motivo chiaro senza andare in rete.
 */
export function indirizzoNonPubblico(indirizzo: string): string | null {
    let url: URL
    try {
        url = new URL(indirizzo)
    } catch {
        return 'not a web address'
    }
    if (url.username || url.password) return 'credentials in the URL'
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/gu, '').replace(/\.$/u, '')
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')
        || host.endsWith('.lan') || host.endsWith('.home.arpa') || !host.includes('.') && !host.includes(':')) {
        return 'a local network name'
    }
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u.exec(host)
    if (v4) return ipv4Pubblico(v4.slice(1).map(Number)) ? null : 'a private, local or reserved IP address'
    if (host.includes(':')) {
        const gruppi = gruppiIpv6(host)
        return gruppi && ipv6Pubblico(gruppi) ? null : 'a private, local or reserved IP address'
    }
    return null
}

/** Il motivo nel nome dei codici del lettore nativo (`TalosSafeWebClient.blocked`), così il telefono ne ha uno solo. */
export type TalosMotivoIndirizzoBloccato = 'invalid' | 'scheme' | 'credentials' | 'cleartext' | 'hostname' | 'address'

export interface TalosOpzioniIndirizzo {
    /**
     * L'indirizzo che la PERSONA ha scritto nelle impostazioni (SearXNG, endpoint di ricerca). La stessa origine (schema, host,
     * porta) può stare nella rete di casa, con la regola del chiaro di `talosClassifyProviderEndpoint`; tutto il resto è pubblico o
     * niente.
     */
    readonly permessoDallaPersona?: string | null
}

function origine(indirizzo: string | null | undefined): string | null {
    if (!indirizzo) return null
    try { return new URL(indirizzo.trim()).origin } catch { return null }
}

/**
 * `null` = si può chiedere; altrimenti il codice `TALOS_WEB_URL_BLOCKED:<motivo>`, lo stesso del lettore nativo, così
 * `talosWebFailureCode` e le frasi per la persona non cambiano.
 */
export function talosIndirizzoDiReteBloccato(indirizzo: string, opzioni: TalosOpzioniIndirizzo = {}): string | null {
    const verdetto = talosClassifyProviderEndpoint(typeof indirizzo === 'string' ? indirizzo : '')
    if (!verdetto.allowed) {
        if (verdetto.reason === 'malformed') return 'TALOS_WEB_URL_BLOCKED:invalid'
        if (verdetto.reason === 'scheme') return 'TALOS_WEB_URL_BLOCKED:scheme'
        if (verdetto.reason === 'credentials') return 'TALOS_WEB_URL_BLOCKED:credentials'
    }
    const permessa = origine(opzioni.permessoDallaPersona)
    if (permessa !== null && origine(indirizzo) === permessa) {
        // L'origine della persona: vale la sua regola intera, chiaro compreso.
        return verdetto.allowed ? null : 'TALOS_WEB_URL_BLOCKED:cleartext'
    }
    const chiuso = indirizzoNonPubblico(indirizzo)
    if (chiuso === null) return null
    if (chiuso === 'credentials in the URL') return 'TALOS_WEB_URL_BLOCKED:credentials'
    if (chiuso === 'not a web address') return 'TALOS_WEB_URL_BLOCKED:invalid'
    return chiuso === 'a local network name' ? 'TALOS_WEB_URL_BLOCKED:hostname' : 'TALOS_WEB_URL_BLOCKED:address'
}

/** Gli stati di rinvio che si seguono, come il lettore nativo (`TalosSafeWebClient.isRedirect`). */
export function talosEUnRinvio(stato: number): boolean {
    return stato === 301 || stato === 302 || stato === 303 || stato === 307 || stato === 308
}

/** Quanti rinvii, come il lettore nativo (`TalosSafeWebClient.MAX_REDIRECTS`). */
export const TALOS_RINVII_MASSIMI = 5
