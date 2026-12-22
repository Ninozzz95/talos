import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * ⛔ P012 (riga 52, telefono 0.1.54): la finestra dell'artefatto del telefono ha gli script accesi, e `connect-src 'none'` non
 * ferma WebRTC: una pagina del modello crea `RTCPeerConnection` con `stun:`/`turn:` verso host e porta scelti da lei (misurato sul
 * PC con Chrome 152, `harness-ui/desktop/finestra-artefatto.mjs` in testa). Sul PC lo strato 1 è `Connection-Allowlist:
 * (response-origin)` su ogni pagina resa; Chromium 152 la applica di serie anche in Android WebView e chiude fetch, WebSocket,
 * navigazione E WebRTC (Intent to Ship su blink-dev). Qui la stessa regola, sulla risposta di `TalosArtifactPathHandler`.
 * Sotto WebView 152 l'intestazione è ignorata: la finestra non parte (chiusa, come senza MULTI_PROFILE).
 * Una cornice figlia che crea `RTCPeerConnection` sotto la lista fa cadere il processo che disegna, e su Android quel processo è
 * uno per tutta l'app: la finestra dell'artefatto e la WebView principale (Capacitor) prendono la caduta su di sé.
 *
 * Gradle non gira in questa corsia (RAM): la prova legge la STRUTTURA del sorgente senza i commenti (giallo del revisore, 5 mutanti
 * vivi sulla prima versione). `TALOS_ARTEFATTO_RADICE` punta a una COPIA di `android/app/src/main/java/ai/talos` per i mutanti.
 */
const QUI = dirname(fileURLToPath(import.meta.url))
const RADICE = process.env.TALOS_ARTEFATTO_RADICE ?? resolve(QUI, '..', 'android', 'app', 'src', 'main', 'java', 'ai', 'talos')
/** Un file che manca è un sorgente vuoto: la prova che lo usa cade col suo nome, le altre girano. */
function leggi(relativo) {
    try { return senzaCommenti(readFileSync(join(RADICE, relativo), 'utf8')) } catch { return '' }
}
const gestore = leggi('artifact/TalosArtifactPathHandler.kt')
const finestra = leggi('artifact/TalosArtifactActivity.kt')
const versione = leggi('artifact/TalosArtifactWebView.kt')
const principale = leggi('TalosRendererCaduto.kt')
const attivita = leggi('MainActivity.java')

/** Il sorgente senza commenti a blocco e di riga (un `//` dopo `:` o `"` resta: `https://`). */
function senzaCommenti(testo) {
    return testo.replace(/\/\*[\s\S]*?\*\//gu, '').split('\n').map((riga) => riga.replace(/(^|[^:"])\/\/.*$/u, '$1')).join('\n')
}

/** Il corpo di `fun nome(...)` (o del metodo Java `nome(`): fra le graffe, o l'espressione dopo `=` fino alla riga vuota. */
function corpo(testo, nome, { java = false } = {}) {
    const inizio = java ? testo.search(new RegExp(`\\s${nome}\\(`, 'u')) : testo.indexOf(`fun ${nome}(`)
    if (inizio < 0) return null
    let i = testo.indexOf('(', inizio)
    for (let livello = 0; i < testo.length; i += 1) {
        if (testo[i] === '(') livello += 1
        if (testo[i] === ')' && --livello === 0) break
    }
    const apri = testo.indexOf('{', i)
    const uguale = testo.indexOf('=', i)
    if (uguale >= 0 && (apri < 0 || uguale < apri) && /^[\s:A-Za-z<>?,.]*$/u.test(testo.slice(i + 1, uguale))) {
        const vuota = /\n[ \t]*\n/u.exec(testo.slice(uguale))
        return testo.slice(uguale, vuota ? uguale + vuota.index : undefined)
    }
    let livello = 0
    for (let j = apri; j < testo.length; j += 1) {
        if (testo[j] === '{') livello += 1
        if (testo[j] === '}' && --livello === 0) return testo.slice(apri, j + 1)
    }
    return null
}

/** Le espressioni dei `return` di un corpo (Kotlin o Java), senza i `return@etichetta` delle lambde. */
const ritorni = (testo) => [...testo.matchAll(/\breturn\b(?!@)[ \t]*([^\n;]*)/gu)].map((m) => m[1].trim())

describe('P012 la finestra dell artefatto del telefono non parla con la rete', () => {
    it('ART-RETE-TEL-01 la risposta porta Connection-Allowlist: (response-origin) e basta, senza webrtc né rimandi', () => {
        assert.match(gestore, /^\s*const val LISTA_CONNESSIONI = "\(response-origin\)"\s*$/mu, 'un solo letterale, niente concatenazioni')
        assert.doesNotMatch(gestore, /webrtc|redirects/iu, 'nessuna opzione che riapre WebRTC o i rimandi, nemmeno in un altra costante')
        const risposta = corpo(gestore, 'response')
        assert.ok(risposta, 'response() c è')
        const mappa = /mapOf\(([\s\S]*?)\)\s*,\s*ByteArrayInputStream/u.exec(risposta)?.[1]
        assert.ok(mappa, 'le intestazioni sono la mappa passata a WebResourceResponse')
        assert.match(mappa, /^\s*"Connection-Allowlist" to LISTA_CONNESSIONI,\s*$/mu)
        assert.equal(mappa.match(/"Connection-Allowlist"/gu).length, 1, 'una lista sola: due farebbero una lista non valida')
    })

    it('ART-RETE-TEL-02 ogni risposta passa da response(): la CSP e la lista non si saltano', () => {
        assert.equal(gestore.match(/WebResourceResponse\(/gu).length, 1, 'un solo costruttore di WebResourceResponse, dentro response()')
        assert.match(corpo(gestore, 'response'), /WebResourceResponse\(/u)
        const gestisci = corpo(gestore, 'handle')
        assert.ok(gestisci, 'handle() c è')
        const tutti = ritorni(gestisci)
        assert.ok(tutti.length >= 2, `handle() ha la sua risposta e il 404: ${JSON.stringify(tutti)}`)
        for (const r of tutti) assert.match(r, /^response\(/u, `handle() risponde solo con response(): ${r}`)
    })

    it('ART-RETE-TEL-03 la CSP resta quella di prima: origine nulla e nessuna connessione', () => {
        const m = /const val CSP = ((?:"[^"]*"\s*\+?\s*)+)/u.exec(gestore)
        const csp = m ? [...m[1].matchAll(/"([^"]*)"/gu)].map((x) => x[1]).join('') : null
        assert.ok(csp?.startsWith("sandbox allow-scripts; default-src 'none'; "), csp)
        assert.match(csp, /connect-src 'none'/u)
        assert.doesNotMatch(csp, /allow-same-origin/u)
        assert.match(corpo(gestore, 'response'), /^\s*"Content-Security-Policy" to CSP,\s*$/mu)
    })

    it('ART-RETE-TEL-04 sotto WebView 152, o con versione ignota, la finestra non parte (chiusa)', () => {
        assert.match(versione, /^\s*const val MINIMA = 152\s*$/mu)
        const basta = corpo(versione, 'versioneBasta')
        assert.ok(basta, 'versioneBasta() c è')
        assert.match(basta, /=\s*versionName\s*\?:\s*return false/u, 'versione assente = chiusa')
        assert.match(basta, /toIntOrNull\(\)\s*\?:\s*return false/u, 'versione illeggibile = chiusa')
        assert.deepEqual(ritorni(basta), ['false', 'false', 'maggiore >= MINIMA'])
        const isolata = corpo(finestra, 'isolationAvailable')
        assert.ok(isolata, 'isolationAvailable() c è')
        assert.match(isolata, /&&\s*TalosArtifactWebView\.versioneBasta\(WebViewCompat\.getCurrentWebViewPackage\(this\)\?\.versionName\)/u)
        const crea = corpo(finestra, 'onCreate')
        assert.match(crea, /if \(!isolationAvailable\(\)\) \{\s*setContentView\(conTestata\(unsupportedView\(\), chrome, titolo\)\)\s*return\s*\}/u)
        assert.ok(crea.indexOf('isolationAvailable()') < crea.indexOf('WebView(this)'), 'il controllo viene prima della WebView')
    })

    it('ART-RETE-TEL-05 se il processo della pagina cade, la finestra lo prende su di sé e si chiude', () => {
        const caduta = corpo(finestra, 'onRenderProcessGone')
        assert.ok(caduta, 'onRenderProcessGone c è nel WebViewClient della finestra')
        assert.deepEqual(ritorni(caduta), ['true'], 'un solo ritorno, ed è true')
        const fine = caduta.lastIndexOf('return true')
        for (const passo of ['removeView(view)', 'view.destroy()', 'finish()']) {
            const dove = caduta.indexOf(passo)
            assert.ok(dove >= 0 && dove < fine, `${passo} prima del ritorno`)
        }
        assert.doesNotMatch(caduta, /super\.onRenderProcessGone/u)
    })

    it('ART-RETE-TEL-06 la WebView principale prende la caduta: una ricarica sola, poi un errore semplice', () => {
        assert.match(principale, /class TalosRendererCaduto\(private val attivita: Activity\) : WebViewListener\(\)/u)
        assert.match(principale, /^\s*const val RICARICHE_MASSIME = 1\s*$/mu)
        const caduta = corpo(principale, 'onRenderProcessGone')
        assert.ok(caduta, 'onRenderProcessGone c è nel WebViewListener')
        assert.deepEqual(ritorni(caduta), ['true'], 'un solo ritorno, ed è true')
        const fine = caduta.lastIndexOf('return true')
        const passi = ['removeView(webView)', 'webView.destroy()', 'if (ricaricaConsentita())', 'attivita.recreate()', 'else', 'attivita.setContentView(']
        let prima = -1
        for (const passo of passi) {
            const dove = caduta.indexOf(passo, prima + 1)
            assert.ok(dove > prima && dove < fine, `${passo} in ordine e prima del ritorno`)
            prima = dove
        }
        assert.match(corpo(principale, 'ricaricaConsentita'), /ricaricheFatte\.incrementAndGet\(\)\s*<=\s*RICARICHE_MASSIME/u)
        assert.match(principale, /private val ricaricheFatte = AtomicInteger\(0\)/u, 'il conto vive nel processo, non nell activity ricreata')
        assert.doesNotMatch(principale, /ricaricheFatte\.(set|getAndSet|compareAndSet|decrementAndGet|lazySet)\(/u, 'il conto non si azzera: niente giro di ricariche')
        const crea = corpo(attivita, 'onCreate', { java: true })
        const sopra = crea.indexOf('super.onCreate(savedInstanceState);')
        const ascolto = crea.indexOf('getBridge().addWebViewListener(new TalosRendererCaduto(this));')
        assert.ok(sopra >= 0 && ascolto > sopra, 'l ascolto si posa dopo super.onCreate, quando il ponte c è')
        // due ascolti = due conti: il secondo brucia la sola ricarica e mostra subito l errore
        assert.equal(attivita.split('addWebViewListener(').length - 1, 1, 'un solo ascolto in tutta MainActivity')
    })
})
